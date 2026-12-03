import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { transform } from 'esbuild';
const source = await readFile(new URL('../supabase/functions/send-bird-email/handler.ts', import.meta.url), 'utf8');
const compiled = await transform(source, { loader: 'ts', format: 'cjs' });
const module = { exports: {} };
new Function('module', 'exports', compiled.code)(module, module.exports);
const { createBirdEmailHandler, birdHost, emailConfiguration, notificationBody, inventoryVariables, deliveryOutcome, birdErrorSummary } = module.exports;
const templateConfig = { templateSlug: 'inventory-shortage-alert', dashboardUrl: 'https://inventory.example.com/' };
const workerToken = 'worker-secret-for-local-tests-0123456789';
const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const testId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const newJob = (notification_id = id) => ({ notification_id, episode_id: id, kind: 'shortage', status: 'pending', due: true,
  recipient_user_id: 'manager', recipient_email: 'recipient@example.com', send_attempts: 0, provider_message_id: null, snapshot: { product_name: 'Cups', sku: 'CUP', quantity: 2.5,
    threshold: 5, reorder_quantity: 10, unit: 'CASE', location_name: 'Store', location_code: 'MAIN', detected_at: '2026-11-11T12:00:00Z' } });

// A minimal mocked RPC contract. Lease/uniqueness constraints and scan behavior
// still require PostgreSQL integration testing; this suite makes no DB claims.
function fixture(options = {}) {
  let recipients = options.recipients ?? [{ user_id: 'manager', email: 'recipient@example.com' }];
  const jobs = new Map(); const batches = new Set();
  if (!options.empty) recipients.forEach((r, i) => { const jobId = i === 0 ? id : crypto.randomUUID(); jobs.set(jobId, { ...newJob(jobId), recipient_user_id: r.user_id, recipient_email: r.email }); });
  const calls = [], http = [], accepted = new Map();
  let authCalls = 0, finishFailures = options.finishFailures ?? 0, loseResponse = options.loseResponse ?? false;
  const db = {
    auth: { async getUser(token) { authCalls++; return token === 'admin-session'
      ? { data: { user: { id: 'user' } }, error: null } : { data: {}, error: new Error('Invalid token') }; } },
    from(table) {
      let chosenId;
      const query = { select() { return query; }, eq(column, value) { chosenId = value; return query; },
        async single() { return { data: { role_code: options.role ?? 'admin', is_active: options.active ?? true }, error: options.accountError ?? null }; },
        async maybeSingle() { return { data: jobs.get(chosenId) ?? null, error: null }; },
      }; return query;
    },
    async rpc(name, args = {}) {
      calls.push({ name, args });
      if (options.rpcFailure === name) return { data: null, error: new Error('Database unavailable') };
      if (name === 'reconcile_shortages') return { data: { queued: 0, eligible_recipients: recipients.length }, error: null };
      if (name === 'enqueue_shortage_test') {
        if (!batches.has(args.p_test_id)) {
          batches.add(args.p_test_id);
          recipients.forEach(r => { const jobId = crypto.randomUUID(); jobs.set(jobId, { ...newJob(jobId), test_batch_id: args.p_test_id,
            recipient_user_id: r.user_id, recipient_email: r.email, episode_id: null, kind: 'test', snapshot: { kind: 'test' } }); });
        }
        return { data: args.p_test_id, error: null };
      }
      if (name === 'shortage_notification_status') {
        const entries = [...jobs.values()].filter(j => j.notification_id === args.p_id || j.test_batch_id === args.p_id);
        if (!entries.length && !batches.has(args.p_id)) return { data: null, error: null };
        return { data: { notification_id: args.p_id, recipient_count: entries.length,
          status: !entries.length ? 'no_recipients' : entries.every(j => j.status === 'delivered') ? 'delivered' : entries[0].status,
          send_attempts: entries.reduce((sum,j) => sum+j.send_attempts,0),
          provider_message_ids: entries.map(j => j.provider_message_id).filter(Boolean), notifications: entries }, error: null };
      }
      if (name === 'claim_shortage_notification') {
        const job = [...jobs.values()].find(j => (!args.p_only_id || j.notification_id === args.p_only_id || j.test_batch_id === args.p_only_id) && j.due && ['pending', 'accepted'].includes(j.status));
        if (!job) return { data: [], error: null };
        job.due = false; job.status = 'processing'; job.lease_token = crypto.randomUUID();
        return { data: [{ ...job }], error: null };
      }
      const job = jobs.get(args.p_id);
      if (!job || job.lease_token !== args.p_lease) return { data: name === 'prepare_shortage_notification' ? [] : false, error: null };
      if (name === 'prepare_shortage_notification') {
        if (!recipients.some(r => r.user_id === job.recipient_user_id && r.email === job.recipient_email)) {
          job.status = job.send_attempts ? 'needs_review' : 'cancelled'; return { data: [], error: null };
        }
        if (options.cancelBeforeSend || (job.key_fingerprint && job.key_fingerprint !== args.p_key_fingerprint)) {
          job.status = 'needs_review'; return { data: [], error: null };
        }
        job.request_body ??= args.p_body; job.api_host ??= args.p_api_host; job.key_fingerprint ??= args.p_key_fingerprint;
        job.send_attempts++;
        return { data: [{ ...job }], error: null };
      }
      if (name === 'finish_shortage_notification') {
        if (finishFailures > 0) { finishFailures--; return { data: null, error: new Error('Lost DB response') }; }
        job.status = args.p_outcome === 'retry' ? job.provider_message_id ? 'accepted' : 'pending' : args.p_outcome;
        job.provider_message_id ??= args.p_provider_id;
        job.delivery = args.p_delivery; job.last_error = args.p_error;
        return { data: !options.lostLease, error: null };
      }
      throw new Error('Unexpected RPC ' + name);
    },
  };
  async function fakeFetch(url, request) {
    http.push({ url, ...request });
    if (options.providerStatus) return Response.json(options.providerBody ?? { code: options.providerCode ?? 'ERROR' },
      { status: options.providerStatus, headers: options.providerHeaders });
    if (request.method === 'GET') return Response.json({ id: decodeURIComponent(url.split('/').at(-1)), status: 'delivered', delivered_count: 1 });
    if (JSON.parse(request.body).to[0] === options.failRecipient) return Response.json({ code: 'ERROR' }, { status: 503 });
    const key = request.headers['Idempotency-Key'];
    if (accepted.has(key)) assert.equal(request.body, accepted.get(key), 'Bird retry body must match exactly');
    accepted.set(key, request.body);
    if (loseResponse) { loseResponse = false; throw new Error('Provider accepted but response was lost'); }
    if (options.malformedSuccess) return Response.json({ status: 'accepted' }, { status: 202 });
    return Response.json({ id: [...accepted.keys()].indexOf(key) === 0 ? 'em_test' : 'em_test_' + [...accepted.keys()].indexOf(key), status: 'accepted', accepted_count: 1, delivered_count: 0 }, { status: 202 });
  }
  const deps = { createClient: () => db, url: 'https://example.supabase.co', serviceKey: 'server-only', apiKey: 'bk_us1_fake',
    fromEmail: 'alerts@example.com', ...templateConfig, workerToken, fetch: fakeFetch };
  const invoke = (body = { action: 'process' }, token = workerToken, overrides = {}) => createBirdEmailHandler({ ...deps, ...overrides })(
    new Request('https://example.supabase.co/functions/v1/send-bird-email', { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: JSON.stringify(body) }));
  return { invoke, jobs, calls, http, accepted, deps, setRecipients(value) { recipients = value; }, authCalls: () => authCalls,
    due(jobId = id) { jobs.get(jobId).due = true; },
    recoverLease(jobId = id) { jobs.get(jobId).due = true; jobs.get(jobId).status = 'pending'; } };
}

test('anonymous, invalid credentials and non-admin roles never process or send mail', async () => {
  for (const options of [{}, { role: 'manager' }, { role: 'guest' }, { role: 'server' }, { active: false }, { accountError: new Error('Denied') }]) {
    const f = fixture(options);
    assert.equal((await f.invoke({}, '')).status, 401);
    assert.equal((await f.invoke({}, 'invalid')).status, 401);
    if (Object.keys(options).length) assert.equal((await f.invoke({}, 'admin-session')).status, 403);
    assert.equal(f.http.length, 0); assert.equal(f.calls.length, 0);
  }
});
test('dedicated worker credentials only process, never send arbitrary content or invoke admin tests', async () => {
  const f = fixture();
  assert.equal((await f.invoke({ action: 'test' })).status, 403);
  assert.equal((await f.invoke({ action: 'process', to: ['attacker@example.com'] })).status, 400);
  assert.equal((await f.invoke({ action: 'status', notification_id: id })).status, 403);
  assert.equal(f.calls.length, 0); assert.equal(f.http.length, 0);
  assert.equal((await f.invoke()).status, 200); assert.equal(f.authCalls(), 0);
});
test('unsupported Bird key disables sending before claiming work', async () => {
  for (const overrides of [{ apiKey: 'invalid' }]) {
    const f = fixture(); assert.equal((await f.invoke({ action: 'process' }, workerToken, overrides)).status, 503);
    assert.equal(f.calls.length, 0); assert.equal(f.http.length, 0);
  }
});
test('shortage processing sends the persisted payload and records acceptance, not delivery', async () => {
  const f = fixture(); const response = await f.invoke();
  assert.equal(response.status, 200);
  assert.equal(f.jobs.get(id).status, 'accepted');
  assert.equal(f.http[0].headers['Idempotency-Key'], `sygkro-shortage/${id}`);
  const body = JSON.parse(f.http[0].body);
  assert.equal(body.from.email, 'alerts@example.com'); assert.deepEqual(body.to, ['recipient@example.com']);
  assert.equal(body.template.parameters.low_stock_items[0].quantity, 2.5);
  assert.equal(body.template.slug, 'inventory-shortage-alert');
  assert.equal(body.subject, undefined); assert.equal(body.html, undefined); assert.equal(body.text, undefined);
  assert.equal(body.reference, `sygkro-shortage/${id}`);
  assert.ok(f.calls.findIndex(c => c.name === 'prepare_shortage_notification') < f.calls.findIndex(c => c.name === 'finish_shortage_notification'));
});
test('repeated and concurrent invocations do not resend a claimed or accepted job', async () => {
  const f = fixture(); await Promise.all([f.invoke(), f.invoke()]); await f.invoke();
  assert.equal(f.http.filter(r => r.method === 'POST').length, 1);
  assert.equal(f.accepted.size, 1);
});
test('one shortage fans out to multiple DB recipients with independent private deliveries', async () => {
  const f = fixture({ recipients: [{ user_id: 'manager', email: 'manager@example.com' }, { user_id: 'admin', email: 'admin@example.com' }] });
  await f.invoke(); await f.invoke();
  assert.equal(f.jobs.size, 2);
  assert.equal(f.http.filter(r => r.method === 'POST').length, 2);
  assert.deepEqual(new Set(f.http.map(r => JSON.parse(r.body).to[0])), new Set(['manager@example.com','admin@example.com']));
  assert.ok(f.http.every(r => JSON.parse(r.body).to.length === 1));
  assert.equal(new Set(f.http.map(r => r.headers['Idempotency-Key'])).size, 2);
});
test('retrying one failed recipient does not resend a successful recipient', async () => {
  const f = fixture({ recipients: [{ user_id: 'manager', email: 'good@example.com' }, { user_id: 'admin', email: 'bad@example.com' }], failRecipient: 'bad@example.com' });
  await f.invoke();
  for (const job of f.jobs.values()) job.due = true;
  await f.invoke();
  assert.equal(f.http.filter(r => r.method === 'POST' && JSON.parse(r.body).to[0] === 'good@example.com').length, 1);
  assert.equal(f.http.filter(r => r.method === 'POST' && JSON.parse(r.body).to[0] === 'bad@example.com').length, 2);
  assert.equal([...f.jobs.values()].find(j => j.recipient_email === 'good@example.com').status, 'delivered');
});
test('no eligible recipients is reported explicitly without requiring a static email setting', async () => {
  const f = fixture({ recipients: [] }); const response = await f.invoke();
  assert.equal(response.status, 200);
  assert.equal((await response.json()).eligible_recipients, 0);
  assert.equal(f.http.length, 0);
  await f.invoke({ action: 'test', test_id: testId }, 'admin-session');
  const status = await f.invoke({ action: 'status', notification_id: testId }, 'admin-session');
  assert.equal((await status.json()).status, 'no_recipients');
});
test('revoked membership prevents new sends; uncertain attempts are not redirected', async () => {
  const f = fixture(); f.setRecipients([]); await f.invoke();
  assert.equal(f.http.length, 0); assert.equal(f.jobs.get(id).status, 'cancelled');
  const uncertain = fixture({ loseResponse: true }); await uncertain.invoke();
  uncertain.setRecipients([{ user_id: 'manager', email: 'new-address@example.com' }]); uncertain.due(); await uncertain.invoke();
  assert.equal(uncertain.http.length, 1); assert.equal(uncertain.jobs.get(id).status, 'needs_review');
});
test('test batches notify all eligible managers/admins and deduplicate repeated batch IDs', async () => {
  const f = fixture({ empty: true, recipients: [{ user_id: 'manager', email: 'manager@example.com' }, { user_id: 'admin', email: 'admin@example.com' }] });
  await f.invoke({ action: 'test', test_id: testId }, 'admin-session');
  await f.invoke({ action: 'test', test_id: testId }, 'admin-session');
  assert.equal(f.jobs.size, 2); assert.equal(f.http.length, 2);
  const status = await f.invoke({ action: 'status', notification_id: testId }, 'admin-session');
  assert.equal((await status.json()).recipient_count, 2);
});
test('test audiences larger than the worker batch limit receive one first copy each', async () => {
  const f = fixture({ empty: true, recipients: Array.from({ length: 5 }, (_, i) => ({ user_id: `manager-${i}`, email: `manager-${i}@example.com` })) });
  await f.invoke({ action: 'test', test_id: testId }, 'admin-session');
  assert.equal(f.http.length, 3);
  await f.invoke({ action: 'test', test_id: testId }, 'admin-session');
  await f.invoke({ action: 'test', test_id: testId }, 'admin-session');
  assert.equal(f.http.length, 5); assert.equal(f.jobs.size, 5);
  assert.equal(new Set(f.http.map(r => JSON.parse(r.body).to[0])).size, 5);
});
test('a lost Bird response retries the same bytes/key even after snapshot changes', async () => {
  const f = fixture({ loseResponse: true }); await f.invoke();
  assert.equal(f.jobs.get(id).status, 'pending');
  f.jobs.get(id).snapshot.product_name = 'Changed name'; f.due();
  await f.invoke({ action: 'process' }, workerToken);
  assert.equal(f.http.length, 2); assert.equal(f.http[0].body, f.http[1].body);
  assert.equal(f.http[0].headers['Idempotency-Key'], f.http[1].headers['Idempotency-Key']);
  assert.equal(f.accepted.size, 1);
});
test('a lost database acknowledgement after Bird acceptance preserves safe replay', async () => {
  const f = fixture({ finishFailures: 1 }); assert.equal((await f.invoke()).status, 503);
  f.recoverLease(); assert.equal((await f.invoke()).status, 200);
  assert.equal(f.accepted.size, 1); assert.equal(f.http[0].body, f.http[1].body);
});
test('accepted messages are polled by ID until actual delivered counts are recorded, never resent', async () => {
  const f = fixture(); await f.invoke(); f.due(); await f.invoke();
  assert.deepEqual(f.http.map(r => r.method), ['POST', 'GET']);
  assert.match(f.http[1].url, /\/v1\/email\/messages\/em_test$/);
  assert.equal(f.jobs.get(id).status, 'delivered'); assert.equal(f.jobs.get(id).delivery.delivered_count, 1);
});
test('rate limits/server failures retry; invalid send requests stop; missing GETs retry polling', async () => {
  for (const [status, expected] of [[429, 'pending'], [503, 'pending'], [400, 'failed'], [401, 'failed']]) {
    const f = fixture({ providerStatus: status }); await f.invoke(); assert.equal(f.jobs.get(id).status, expected);
  }
  const f = fixture({ providerStatus: 404 }); const job = f.jobs.get(id);
  job.provider_message_id = 'em_test'; job.request_body = '{"to":["recipient@example.com"]}'; job.api_host = 'https://us1.platform.bird.com'; job.status = 'accepted';
  await f.invoke(); assert.equal(f.jobs.get(id).status, 'accepted'); assert.equal(f.http[0].method, 'GET');
});
test('Bird validation errors retain safe diagnostics and never resend a rejected recipient', async () => {
  for (const [code, meaning] of [['E04006', 'sender domain not verified'], ['E04011', 'reserved testing domain']]) {
    const f = fixture({ providerStatus: 422, providerBody: { error: {
      type: 'validation_error', code, name: 'ValidationError',
      message: 'Secret bk_us1_private and recipient@example.com must not be stored',
      request_id: 'req_test123',
      details: [{ param: 'to[0].email', message: 'recipient@example.com is invalid' }],
    } } });
    await f.invoke();
    const job = f.jobs.get(id);
    assert.equal(job.status, 'failed'); assert.equal(job.send_attempts, 1);
    assert.equal(job.provider_message_id, null);
    assert.match(job.last_error, new RegExp(code));
    assert.match(job.last_error, new RegExp(meaning));
    assert.match(job.last_error, /fields=to\[0\]\.email/);
    assert.match(job.last_error, /request_id=req_test123/);
    assert.doesNotMatch(job.last_error, /bk_us1_private|recipient@example.com/);
    f.due(); await f.invoke();
    assert.equal(f.http.length, 1, 'a permanent 422 must not be resent');
  }
  assert.equal(birdErrorSummary(422, { error: { code: 'E04011', name: 'Bad;secret',
    param: 'to[0].email;secret', request_id: 'req_invalid;secret' } }),
  'Bird HTTP 422 (E04011); recipient uses a reserved testing domain');
  assert.match(birdErrorSummary(422, { error: { code: 'E04006', request_id: 'invalid' } }, 'req_header123'),
    /request_id=req_header123/);
});
test('key rotation, pre-send cancellation and malformed provider success never create a fresh send', async () => {
  const cancelled = fixture({ cancelBeforeSend: true }); await cancelled.invoke(); assert.equal(cancelled.http.length, 0);
  const rotated = fixture({ loseResponse: true }); await rotated.invoke(); rotated.due();
  await rotated.invoke({ action: 'process' }, workerToken, { apiKey: 'bk_us1_rotated' });
  assert.equal(rotated.jobs.get(id).status, 'needs_review'); assert.equal(rotated.http.length, 1);
  const malformed = fixture({ malformedSuccess: true }); await malformed.invoke(); assert.equal(malformed.jobs.get(id).status, 'needs_review');
});
test('reusing a stable admin test UUID creates one queue record and one logical email', async () => {
  const f = fixture({ empty: true });
  for (let i = 0; i < 2; i++) assert.equal((await f.invoke({ action: 'test', test_id: testId }, 'admin-session')).status, 200);
  assert.equal(f.jobs.size, 1); assert.equal(f.http.length, 1);
  assert.match(JSON.parse(f.http[0].body).subject, /Integration Test/);
});
test('admin status requests and ID-filtered processing never send unrelated notifications', async () => {
  const f = fixture(); f.jobs.set(testId, { ...newJob(testId), kind: 'test', episode_id: null });
  await f.invoke({ action: 'process', notification_id: testId }, 'admin-session');
  assert.equal(f.jobs.get(id).send_attempts, 0); assert.equal(f.jobs.get(testId).send_attempts, 1);
  const response = await f.invoke({ action: 'status', notification_id: testId }, 'admin-session');
  assert.equal(response.status, 200); assert.equal((await response.json()).status, 'accepted');
  assert.equal((await f.invoke({ action: 'status', notification_id: 'invalid' }, 'admin-session')).status, 400);
});
test('configuration errors and missing database migration never fall back to a direct test email', async () => {
  const f = fixture({ rpcFailure: 'reconcile_shortages' });
  assert.equal((await f.invoke()).status, 503); assert.equal(f.http.length, 0);
});
test('template data stays structured, each message has one DB recipient, and delivery is tracked correctly', () => {
  const config = emailConfiguration({ apiKey: 'bk_eu1_test', fromEmail: 'alerts@example.com', ...templateConfig });
  assert.equal(config.to, undefined); assert.equal(config.host, 'https://eu1.platform.bird.com');
  const job = newJob(); job.snapshot.product_name = '<script>bad</script>\r\nInjected';
  const body = JSON.parse(notificationBody(job, config));
  assert.deepEqual(body.to, ['recipient@example.com']);
  assert.equal(body.template.parameters.low_stock_items[0].name, job.snapshot.product_name);
  assert.equal(body.html, undefined); // Escaping belongs to the published Liquid template.
  assert.equal(deliveryOutcome({ status: 'accepted', delivered_count: 0 }, 1), 'accepted');
  assert.equal(deliveryOutcome({ delivered_count: 1 }, 2), 'accepted');
  assert.equal(deliveryOutcome({ delivered_count: 1, bounced_count: 1 }, 2), 'failed');
  assert.equal(deliveryOutcome({ delivered_count: 2 }, 2), 'delivered');
  assert.throws(() => birdHost('unknown'));
});
test('preflight and unsupported methods do not access database or Bird', async () => {
  const f = fixture(); const handler = createBirdEmailHandler(f.deps);
  assert.equal((await handler(new Request('https://example.com', { method: 'OPTIONS' }))).status, 200);
  assert.equal((await handler(new Request('https://example.com'))).status, 405);
  assert.equal(f.calls.length, 0); assert.equal(f.http.length, 0);
});

test('combined arrays classify zero, negative, low and threshold stock without duplicate positions', () => {
  const item = (inventory_level_id, quantity, reorder_level = 5) => ({ inventory_level_id, name: 'Cups', quantity, reorder_level });
  const v = inventoryVariables([item('a', 0), item('b', -1), item('c', 2.5), item('d', 5), item('c', 2.5), item('e', 6)]);
  assert.equal(v.out_of_stock_count, 2); assert.equal(v.low_stock_count, 2); assert.equal(v.total_shortages, 4);
  assert.equal(v.low_stock_items[0].quantity, 2.5);
  assert.equal(inventoryVariables([item('a', 0)]).low_stock_count, 0);
  assert.equal(inventoryVariables([item('a', 1)]).out_of_stock_count, 0);
  assert.equal(inventoryVariables([]).total_shortages, 0);
  for (const invalid of [undefined, null, '5', NaN, Infinity]) {
    assert.throws(() => inventoryVariables([item('bad', invalid)]), /Invalid inventory/);
    assert.throws(() => inventoryVariables([{ ...item('bad', 1), reorder_level: invalid }]), /Invalid inventory/);
  }
});

test('combined template preserves arrays, manager, dashboard and all counts', async () => {
  const f = fixture();
  f.jobs.get(id).snapshot = { manager_name: 'Alex', items: [
    { inventory_level_id: 'a', name: 'Cups (MAIN, CASE)', quantity: 0, reorder_level: 5 },
    { inventory_level_id: 'b', name: 'Plates (MAIN, EACH)', quantity: 2, reorder_level: 10 },
  ] };
  await f.invoke();
  const p = JSON.parse(f.http[0].body).template.parameters;
  assert.equal(p.manager_name, 'Alex'); assert.equal(p.dashboard_url, templateConfig.dashboardUrl);
  assert.equal(p.total_shortages, 2); assert.equal(p.low_stock_count, 1); assert.equal(p.out_of_stock_count, 1);
  assert.deepEqual(p.out_of_stock_items, [{ name: 'Cups (MAIN, CASE)', quantity: 0, reorder_level: 5 }]);
  assert.equal(f.http.length, 1);
});

test('empty queue sends nothing; invalid or empty shortage snapshot records review without sending', async () => {
  const empty = fixture({ empty: true }); await empty.invoke(); assert.equal(empty.http.length, 0);
  for (const items of [[], [{ name: 'Cups', quantity: 'invalid', reorder_level: 5 }], [{ name: 'Cups', quantity: 1 }]]) {
    const f = fixture(); f.jobs.get(id).snapshot = { items }; await f.invoke();
    assert.equal(f.http.length, 0); assert.equal(f.jobs.get(id).status, 'needs_review');
    assert.ok(f.jobs.get(id).last_error);
  }
});

test('new shortage configuration errors are recorded without HTTP', async () => {
  for (const overrides of [{ fromEmail: '' }, { templateSlug: '' }, { dashboardUrl: 'http://localhost:3000' },
    { dashboardUrl: 'not-a-url' }, { dashboardUrl: 'https://user:password@inventory.example.com' }, { apiUrl: 'https://attacker.example.com' },
    { apiUrl: 'https://eu1.platform.bird.com/v1/email/messages' }]) {
    const f = fixture(); const response = await f.invoke({ action: 'process' }, workerToken, overrides);
    assert.equal(response.status, 200);
    assert.equal(f.jobs.get(id).status, 'needs_review'); assert.ok(f.jobs.get(id).last_error);
    assert.equal(f.http.length, 0);
  }
});

test('inline tests ignore template settings and polling ignores all send configuration', async () => {
  const f = fixture({ empty: true });
  await f.invoke({ action: 'test', test_id: testId }, 'admin-session', { templateSlug: '', dashboardUrl: 'invalid' });
  assert.equal(f.http.length, 1);
  const job = [...f.jobs.values()][0]; job.due = true;
  await f.invoke({ action: 'process' }, workerToken, { fromEmail: '', templateSlug: '', dashboardUrl: 'invalid', apiUrl: 'invalid' });
  assert.equal(f.http[1].method, 'GET'); assert.equal(job.status, 'delivered');
});

test('frozen retries preserve bytes despite removed send configuration', async () => {
  const f = fixture({ loseResponse: true }); await f.invoke(); f.due();
  await f.invoke({ action: 'process' }, workerToken, { fromEmail: '', templateSlug: '', dashboardUrl: 'invalid', apiUrl: 'invalid' });
  assert.equal(f.http.length, 2); assert.equal(f.http[0].body, f.http[1].body);
  assert.equal(f.jobs.get(id).status, 'accepted');
});

test('missing dashboard URL permits shortage sends, inline tests and delivery polling', async () => {
  for (const dashboardUrl of [undefined, '', '   ']) {
    const f = fixture();
    assert.equal((await f.invoke({ action: 'process' }, workerToken, { dashboardUrl })).status, 200);
    assert.equal(JSON.parse(f.http[0].body).template.parameters.dashboard_url, '');
    assert.equal(f.jobs.get(id).status, 'accepted');
    f.jobs.get(id).due = true;
    await f.invoke({ action: 'process' }, workerToken, { dashboardUrl });
    assert.equal(f.http[1].method, 'GET');
    assert.equal(f.jobs.get(id).status, 'delivered');
    const t = fixture({ empty: true });
    assert.equal((await t.invoke({ action: 'test', test_id: testId }, 'admin-session', { dashboardUrl })).status, 200);
    assert.equal(t.http.length, 1);
    assert.equal(JSON.parse(t.http[0].body).subject, 'Sygkro Email Integration Test');
  }
});
