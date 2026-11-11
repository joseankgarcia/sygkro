import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { transform } from 'esbuild';

const source = await readFile(new URL('../supabase/functions/admin-users/handler.ts', import.meta.url), 'utf8');
const bundle = await transform(source, { loader: 'ts', format: 'cjs' });
const module = { exports: {} };
new Function('module', 'exports', bundle.code)(module, module.exports);
const { createAdminUsersHandler } = module.exports;
const callerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const targetId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const appUser = { user_id: targetId, display_name: 'Taylor Example', email: 'taylor@example.com', role_code: 'guest', is_active: true, created_at: '2026-09-01T12:00:00Z', role_updated_at: null };

function setup(options = {}) {
  const calls = [];
  const tables = [];
  const metadataIds = [];
  let privilegedClients = 0;
  const permissions = options.permissions ?? ['iam.read', 'iam.manage', 'audit.read'];
  const access = options.noAccess ? null : { user_id: options.accessId ?? callerId, is_active: options.active ?? true, permissions };
  const query = (table) => {
    tables.push(table);
    let update;
    const chain = {};
    for (const method of ['select', 'eq', 'order', 'range', 'or', 'gte', 'limit', 'update']) {
      chain[method] = (...args) => { calls.push({ table, method, args }); if (method === 'update') update = args[0]; return chain; };
    }
    const result = () => {
      if (table === 'current_user_access') return { data: access, error: options.accessError ?? null };
      if (table === 'app_users' && update) return options.updateError ? { data: null, error: options.updateError } : { data: { ...appUser, ...update }, error: null };
      if (table === 'app_users') return { data: options.users ?? [appUser], count: 83, error: null };
      if (table === 'app_roles') return { data: [{ role_code: 'guest', role_name: 'Guest' }, { role_code: 'manager', role_name: 'Manager' }, { role_code: 'admin', role_name: 'Administrator' }], error: null };
      if (table === 'audit_log') return { data: [{ audit_id: 17, operation: 'UPDATE', actor_id: callerId, changed_at: '2026-10-20T12:00:00Z', old_data: { role_code: 'manager', is_active: true, private_field: 'must-not-leak' }, new_data: { role_code: 'guest', is_active: false, private_field: 'must-not-leak' } }], error: null };
      throw new Error('Unexpected table ' + table);
    };
    chain.maybeSingle = async () => table === 'app_roles' ? { data: options.invalidRole ? null : { role_code: 'guest' }, error: null } : result();
    chain.then = (resolve, reject) => Promise.resolve(result()).then(resolve, reject);
    return chain;
  };
  const createClient = (_url, key, clientOptions) => {
    if (key === 'server-secret') {
      ++privilegedClients;
      assert.equal(clientOptions.global, undefined, 'privileged client must never inherit caller Authorization');
      return { auth: { admin: { getUserById: async (id) => {
        metadataIds.push(id);
        return options.metadataError ? { data: { user: null }, error: options.metadataError } : { data: { user: {
          id, created_at: '2026-09-01T11:00:00Z', last_sign_in_at: options.neverSignedIn ? undefined : '2026-10-19T10:30:00Z', email_confirmed_at: '2026-09-01T11:05:00Z',
          identities: [{ provider: 'email', identity_data: { secret: 'must-not-leak' } }],
          user_metadata: { secret: 'must-not-leak' }, app_metadata: { secret: 'must-not-leak' }, encrypted_password: 'must-not-leak',
        } }, error: null };
      } } } };
    }
    assert.equal(key, 'public-key');
    assert.equal(clientOptions.global.headers.Authorization, 'Bearer caller-token');
    return { auth: { getUser: async (token) => {
      assert.equal(token, 'caller-token');
      return { data: { user: options.invalidToken ? null : { id: callerId } }, error: options.invalidToken ? new Error('Invalid') : null };
    } }, from: query };
  };
  const handler = createAdminUsersHandler({ createClient, url: 'https://example.supabase.co', publicKey: 'public-key', adminKey: 'server-secret' });
  const invoke = (body, authorization = 'Bearer caller-token') => handler(new Request('https://example.test/admin-users', { method: 'POST', headers: { Authorization: authorization, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
  return { handler, invoke, calls, tables, metadataIds, privilegedClients: () => privilegedClients };
}

test('rejects missing, invalid and expired credentials before privileged operations', async () => {
  for (const options of [{ missing: true }, { invalidToken: true }]) {
    const fixture = setup(options);
    const response = await fixture.invoke({ action: 'list' }, options.missing ? '' : undefined);
    assert.equal(response.status, 401);
    assert.equal(fixture.privilegedClients(), 0);
    assert.deepEqual(fixture.tables, []);
  }
});

test('manager and guest cannot request directory, details, or updates even with forged caller fields', async () => {
  for (const role of ['manager', 'guest', 'server']) {
    for (const action of ['list', 'detail', 'update']) {
      const fixture = setup({ permissions: ['inventory.read'] });
      const response = await fixture.invoke({ action, userId: targetId, role: 'admin', callerId, permissions: ['iam.read', 'iam.manage'], claimedRole: role });
      assert.equal(response.status, 403);
      assert.equal(fixture.privilegedClients(), 0);
      assert.deepEqual(fixture.tables, ['current_user_access']);
    }
  }
});

test('disabled, missing, and mismatched application accounts are denied', async () => {
  for (const options of [{ active: false }, { noAccess: true }, { accessId: targetId }]) {
    const fixture = setup(options);
    assert.equal((await fixture.invoke({ action: 'list' })).status, 403);
    assert.equal(fixture.privilegedClients(), 0);
  }
});

test('permission lookup failure fails closed', async () => {
  const fixture = setup({ accessError: { message: 'Database unavailable' } });
  assert.equal((await fixture.invoke({ action: 'list' })).status, 503);
  assert.equal(fixture.privilegedClients(), 0);
});

test('admin directory joins UUIDs and returns only approved Auth metadata', async () => {
  const fixture = setup();
  const response = await fixture.invoke({ action: 'list', page: 2, role: 'guest', status: 'active', sort: 'role_updated_at', ascending: true, search: 'Taylor', createdAfter: '2026-09-01' });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  const body = await response.json();
  assert.equal(body.users[0].role_code, 'guest');
  assert.equal(body.users[0].last_sign_in_at, '2026-10-19T10:30:00Z');
  assert.deepEqual(body.users[0].providers, ['email']);
  assert.deepEqual(fixture.metadataIds, [targetId]);
  assert.ok(!JSON.stringify(body).includes('must-not-leak'));
  assert.equal(body.total, 83);
  assert.ok(fixture.calls.some((call) => call.method === 'range' && call.args[0] === 25 && call.args[1] === 49));
  assert.ok(fixture.calls.some((call) => call.method === 'eq' && call.args[0] === 'role_code' && call.args[1] === 'guest'));
  assert.ok(fixture.calls.some((call) => call.method === 'eq' && call.args[0] === 'is_active' && call.args[1] === true));
  assert.ok(fixture.calls.some((call) => call.method === 'gte' && call.args[0] === 'created_at'));
});

test('never-signed-in and missing Auth records retain null dates without substitutes', async () => {
  for (const options of [{ neverSignedIn: true }, { metadataError: { status: 404 } }]) {
    const fixture = setup(options);
    const body = await (await fixture.invoke({ action: 'list' })).json();
    assert.equal(body.users[0].last_sign_in_at, null);
    assert.equal(body.users[0].auth_available, !options.metadataError);
    assert.equal(body.users[0].role_updated_at, null);
  }
});

test('Auth outage returns an error rather than inventing metadata', async () => {
  const fixture = setup({ metadataError: { status: 500 } });
  const response = await fixture.invoke({ action: 'list' });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).users, undefined);
});

test('read-only IAM permission cannot change accounts', async () => {
  const fixture = setup({ permissions: ['iam.read'] });
  assert.equal((await fixture.invoke({ action: 'update', userId: targetId, role: 'admin' })).status, 403);
  assert.ok(!fixture.calls.some((call) => call.method === 'update'));
});

test('role and status updates use caller RLS and a strict field allowlist', async () => {
  const fixture = setup();
  const response = await fixture.invoke({ action: 'update', userId: targetId, role: 'manager', isActive: false, email: 'attacker@example.com', updated_by: targetId });
  assert.equal(response.status, 200);
  assert.deepEqual(fixture.calls.find((call) => call.method === 'update').args[0], { role_code: 'manager', is_active: false });
  assert.equal(fixture.privilegedClients(), 0);
});

test('existing final-administrator trigger rejection is surfaced without local changes', async () => {
  const fixture = setup({ updateError: { message: 'The final active administrator cannot be removed or disabled' } });
  const response = await fixture.invoke({ action: 'update', userId: targetId, isActive: false });
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /final active administrator/);
});

test('unknown role and malformed account updates are rejected', async () => {
  const fixture = setup({ invalidRole: true });
  for (const body of [{ role: 'invented' }, { isActive: 'false' }, {}]) {
    assert.equal((await fixture.invoke({ action: 'update', userId: targetId, ...body })).status, 400);
  }
  assert.ok(!fixture.calls.some((call) => call.method === 'update'));
});

test('details show scoped, sanitized account audit history', async () => {
  const fixture = setup();
  const response = await fixture.invoke({ action: 'detail', userId: targetId });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.history[0].previous_role, 'manager');
  assert.equal(body.history[0].is_active, false);
  assert.ok(!JSON.stringify(body).includes('must-not-leak'));
  assert.ok(fixture.calls.some((call) => call.table === 'audit_log' && call.method === 'eq' && call.args[0] === 'record_id' && call.args[1] === targetId));
});

test('IAM reader without audit permission cannot retrieve history', async () => {
  const fixture = setup({ permissions: ['iam.read'] });
  const body = await (await fixture.invoke({ action: 'detail', userId: targetId })).json();
  assert.equal(body.history, null);
  assert.ok(!fixture.tables.includes('audit_log'));
});

test('invalid pagination, dates, sort fields and UUIDs are rejected', async () => {
  const fixture = setup();
  for (const body of [{ page: 0 }, { page: 1.5 }, { sort: 'encrypted_password' }, { createdAfter: 'garbage' }, { roleUpdatedAfter: 'garbage' }, { status: 'maybe' }]) {
    assert.equal((await fixture.invoke({ action: 'list', ...body })).status, 400);
  }
  assert.equal((await fixture.invoke({ action: 'detail', userId: 'not-a-uuid' })).status, 400);
  assert.equal(fixture.privilegedClients(), 0);
});

test('preflight works without credentials; unsupported methods do not read data', async () => {
  const fixture = setup();
  assert.equal((await fixture.handler(new Request('https://example.test', { method: 'OPTIONS' }))).status, 204);
  assert.equal((await fixture.handler(new Request('https://example.test', { method: 'GET' }))).status, 405);
  assert.deepEqual(fixture.tables, []);
});
