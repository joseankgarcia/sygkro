interface Dependencies {
  createClient: (url: string, key: string, options?: any) => any;
  url: string;
  serviceKey: string;
  apiKey: string;
  fromEmail: string;
  templateSlug: string;
  apiUrl?: string;
  dashboardUrl?: string;
  workerToken: string;
  fetch?: typeof fetch;
}
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const email = /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/;
const respond = (body: object, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
});
const escapeHtml = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);
export async function fingerprint(value: string) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))].map(b => b.toString(16).padStart(2, '0')).join('');
}
async function equalSecret(a: string, b: string) {
  const [left, right] = await Promise.all([fingerprint(a), fingerprint(b)]);
  let different = 0;
  for (let i = 0; i < left.length; i++) different |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return different === 0;
}
export function birdHost(key: string) {
  if (key.startsWith('bk_us1_')) return 'https://us1.platform.bird.com';
  if (key.startsWith('bk_eu1_')) return 'https://eu1.platform.bird.com';
  throw new Error('BIRD_API_KEY must be a supported regional Bird email API key.');
}
export function emailConfiguration(deps: Pick<Dependencies, 'apiKey' | 'fromEmail' | 'templateSlug' | 'apiUrl' | 'dashboardUrl'>, inline = false) {
  const from = deps.fromEmail.trim();
  if (!email.test(from) || /[\r\n]/.test(from)) throw new Error('Set BIRD_FROM_EMAIL to a verified sender address.');
  if (!inline && !deps.templateSlug?.trim()) throw new Error('Set BIRD_TEMPLATE_SLUG to the published inventory-shortage-alert template.');
  const host = birdHost(deps.apiKey);
  const configured = deps.apiUrl?.replace(/\/$/, '') || host;
  if (![host, `${host}/v1/email/messages`].includes(configured)) throw new Error('BIRD_API_URL must match the API key region and email messages endpoint.');
  let dashboardUrl = '';
  const configuredDashboard = deps.dashboardUrl?.trim();
  if (!inline && configuredDashboard) {
    let dashboard: URL;
    try { dashboard = new URL(configuredDashboard); } catch { throw new Error('SHORTAGE_DASHBOARD_URL must be a valid HTTPS application URL when configured.'); }
    if (dashboard.protocol !== 'https:' || dashboard.username || dashboard.password) throw new Error('SHORTAGE_DASHBOARD_URL must be an HTTPS application URL.');
    dashboardUrl = dashboard.href;
  }
  return { from, host, templateSlug: deps.templateSlug?.trim() ?? '', dashboardUrl };
}
export function inventoryVariables(items: unknown) {
  if (!Array.isArray(items)) throw new Error('Inventory items must be an array.');
  const seen = new Set<string>();
  const out: { name: string; quantity: number; reorder_level: number }[] = [], low: typeof out = [];
  for (const item of items) {
    if (!item || typeof item.name !== 'string' || !item.name.trim() ||
      typeof item.quantity !== 'number' || !Number.isFinite(item.quantity) ||
      typeof item.reorder_level !== 'number' || !Number.isFinite(item.reorder_level) || item.reorder_level < 0) {
      throw new Error('Invalid inventory name, quantity or reorder level; inspect the queued snapshot.');
    }
    const key = item.inventory_level_id ?? JSON.stringify([item.name, item.quantity, item.reorder_level]);
    if (seen.has(key)) continue;
    seen.add(key);
    const value = { name: item.name, quantity: item.quantity, reorder_level: item.reorder_level };
    if (value.quantity <= 0) out.push(value);
    else if (value.quantity <= value.reorder_level) low.push(value);
  }
  return { out_of_stock_items: out, low_stock_items: low, out_of_stock_count: out.length,
    low_stock_count: low.length, total_shortages: out.length + low.length };
}
export function notificationBody(job: any, config: ReturnType<typeof emailConfiguration>) {
  if (!email.test(job.recipient_email ?? '')) throw new Error('The queued recipient email is invalid.');
  const s = job.snapshot;
  const isTest = job.kind === 'test';
  const lines = isTest ? ['Sygkro email integration test. This message uses the same durable queue and Bird delivery tracking as shortage alerts.'] : [
    `Product: ${s.product_name} (${s.sku})`,
    `Location: ${s.location_name} (${s.location_code})`,
    `Detected stock: ${s.quantity} ${s.unit}`,
    `Shortage threshold: ${s.threshold} ${s.unit}`,
    `Suggested reorder: ${s.reorder_quantity} ${s.unit}`,
    `Detected at: ${s.detected_at}`,
    'Quantities reflect the detected shortage. Check current inventory before ordering.',
  ];
  const variables = isTest ? null : inventoryVariables(s.items ?? [{ name: s.product_name, quantity: s.quantity, reorder_level: s.threshold }]);
  if (variables && variables.total_shortages === 0) throw new Error('No shortages in queued inventory snapshot.');
  const parameters = variables ? { ...variables, manager_name: s.manager_name || 'Manager', dashboard_url: config.dashboardUrl } : null;
  if (parameters && new TextEncoder().encode(JSON.stringify(parameters)).length > 16000) throw new Error('Inventory template parameters exceed the safe Bird size limit.');
  return JSON.stringify({ from: { email: config.from, name: 'Sygkro' }, to: [job.recipient_email],
    ...(isTest ? { subject: 'Sygkro Email Integration Test', text: lines.join('\n'),
      html: `<h2>Sygkro Email Test</h2>${lines.map(line => `<p>${escapeHtml(line)}</p>`).join('')}` }
      : { template: { slug: config.templateSlug, parameters } }),
    category: 'transactional', reference: `sygkro-shortage/${job.notification_id}`,
    metadata: { notification_id: job.notification_id, episode_id: job.episode_id ?? null },
  });
}
// Acceptance is not delivery. Use recipient counters to detect partial failures.
export function deliveryOutcome(data: any, expectedRecipients: number): 'accepted' | 'delivered' | 'failed' {
  const delivered = Number(data.delivered_count ?? 0);
  const failures = Number(data.bounced_count ?? 0) + Number(data.rejected_count ?? 0) + Number(data.complained_count ?? 0);
  if (delivered >= expectedRecipients && failures === 0) return 'delivered';
  if (failures > 0 && delivered + failures >= expectedRecipients) return 'failed';
  if (['failed', 'bounced', 'rejected', 'cancelled'].includes(data.status)) return 'failed';
  return 'accepted';
}

// Persist only allowlisted Bird diagnostics. Provider messages can echo addresses
// or request values, so never store the raw response or its free-form message.
export function birdErrorSummary(status: number, body: unknown, headerRequestId: string | null = null) {
  const root = body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : {};
  const error = root.error && typeof root.error === 'object' && !Array.isArray(root.error)
    ? root.error as Record<string, unknown> : root;
  const code = typeof error.code === 'string' && /^E\d{5}$/.test(error.code) ? error.code : null;
  const type = typeof error.type === 'string' && /^[a-z][a-z_]{0,63}$/.test(error.type) ? error.type : null;
  const name = typeof error.name === 'string' && /^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(error.name) ? error.name : null;
  const requestId = [error.request_id, headerRequestId].find(
    value => typeof value === 'string' && /^req_[A-Za-z0-9_-]{1,80}$/.test(value)) as string | undefined;
  const params = [error.param, ...(Array.isArray(error.details) ? error.details.slice(0, 5).map(detail => detail?.param) : [])]
    .filter((param): param is string => typeof param === 'string' && /^[A-Za-z][A-Za-z0-9_.\[\]-]{0,79}$/.test(param));
  const known = code === 'E04006' ? 'sender domain not verified in this Bird workspace'
    : code === 'E04011' ? 'recipient uses a reserved testing domain' : null;
  return [`Bird HTTP ${status}${code ? ` (${code})` : ''}`, type, name, known,
    params.length ? `fields=${[...new Set(params)].join(',')}` : null,
    requestId ? `request_id=${requestId}` : null].filter(Boolean).join('; ').slice(0, 1000);
}

export function createBirdEmailHandler(deps: Dependencies) {
  const fetcher = deps.fetch ?? fetch;
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response(null, { status: 200, headers: corsHeaders });
    if (req.method !== 'POST') return respond({ error: 'Method not allowed' }, 405);
    const authorization = req.headers.get('Authorization');
    if (!authorization?.startsWith('Bearer ')) return respond({ error: 'Unauthorized' }, 401);
    if (!deps.url || !deps.serviceKey) return respond({ error: 'Supabase server configuration missing' }, 503);
    try {
      const raw = await req.text();
      if (raw.length > 4096) return respond({ error: 'Request too large' }, 400);
      let body: Record<string, unknown>;
      try { body = raw ? JSON.parse(raw) : {}; }
      catch { return respond({ error: 'Invalid JSON' }, 400); }
      if (!body || Array.isArray(body) || typeof body !== 'object' || Object.keys(body).some(k => !['action', 'test_id', 'notification_id'].includes(k))) {
        return respond({ error: 'Only action and notification identifiers are accepted. Recipients come from Supabase; email content is server-defined.' }, 400);
      }
      const action = body.action ?? 'test';
      if (typeof action !== 'string' || !['process', 'test', 'status'].includes(action)) return respond({ error: 'Unsupported action' }, 400);
      const token = authorization.slice(7);
      const scheduler = deps.workerToken.length >= 32 && await equalSecret(token, deps.workerToken);
      if (scheduler && action !== 'process') return respond({ error: 'Worker credentials can only process the queue' }, 403);
      const client = deps.createClient(deps.url, deps.serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
      if (!scheduler) {
        const auth = await client.auth.getUser(token);
        if (auth.error || !auth.data?.user) return respond({ error: 'Invalid session' }, 401);
        const account = await client.from('app_users').select('role_code,is_active').eq('user_id', auth.data.user.id).single();
        if (account.error || !account.data?.is_active || account.data.role_code !== 'admin') return respond({ error: 'Forbidden' }, 403);
      }
      if (action === 'status') {
        if (typeof body.notification_id !== 'string' || !uuid.test(body.notification_id)) return respond({ error: 'notification_id must be a UUID' }, 400);
        const result = await client.rpc('shortage_notification_status', { p_id: body.notification_id });
        if (result.error) throw new Error('Unable to read notification status; verify the shortage migration.');
        return result.data ? respond(result.data) : respond({ error: 'Notification not found' }, 404);
      }
      try { birdHost(deps.apiKey); if (action === 'test') emailConfiguration(deps, true); }
      catch (error) { return respond({ error: (error as Error).message }, 503); }
      const keyHash = await fingerprint(deps.apiKey);
      async function rpc(name: string, args: Record<string, unknown> = {}): Promise<any> {
        const result = await client.rpc(name, args);
        if (result.error) throw new Error(`Database operation ${name} failed. Verify migration and service-role configuration.`);
        return result.data;
      }
      let onlyId: string | null = null;
      if (action === 'process' && body.notification_id !== undefined) {
        if (typeof body.notification_id !== 'string' || !uuid.test(body.notification_id)) return respond({ error: 'notification_id must be a UUID' }, 400);
        onlyId = body.notification_id;
      }
      if (action === 'test') {
        if (body.test_id !== undefined && (typeof body.test_id !== 'string' || !uuid.test(body.test_id))) return respond({ error: 'test_id must be a stable UUID' }, 400);
        onlyId = (body.test_id as string | undefined) ?? crypto.randomUUID();
        await rpc('enqueue_shortage_test', { p_test_id: onlyId });
      }
      const scan = await rpc('reconcile_shortages');
      const results: object[] = [];
      for (let i = 0; i < 3; i++) {
        const claimed = await rpc('claim_shortage_notification', { p_only_id: onlyId });
        let job = claimed?.[0];
        if (!job) break;
        const finish = async (outcome: string, provider: any = null, error: string | null = null) => {
          const saved = await rpc('finish_shortage_notification', {
            p_id: job.notification_id, p_lease: job.lease_token, p_outcome: outcome,
            p_provider_id: provider?.id ?? null, p_provider_status: provider?.status ?? null,
            p_delivery: provider ? { delivered_count: provider.delivered_count ?? 0, bounced_count: provider.bounced_count ?? 0,
              rejected_count: provider.rejected_count ?? 0, complained_count: provider.complained_count ?? 0,
              accepted_count: provider.accepted_count ?? 0 } : null,
            p_error: error,
          });
          if (!saved) throw new Error('Worker lease changed before the result was saved; do not manually resend.');
          results.push({ notification_id: job.notification_id, outcome, provider_message_id: provider?.id ?? job.provider_message_id ?? null });
        };
        if (!job.provider_message_id) {
          let requestBody: string;
          let host = job.api_host;
          try {
            if (job.request_body) requestBody = job.request_body;
            else {
              const config = emailConfiguration(deps, job.kind === 'test');
              host = config.host;
              requestBody = notificationBody(job, config);
            }
          }
          catch (error) { await finish('needs_review', null, (error as Error).message); continue; }
          const prepared = await rpc('prepare_shortage_notification', { p_id: job.notification_id, p_lease: job.lease_token,
            p_body: requestBody, p_api_host: host, p_key_fingerprint: keyHash });
          if (!prepared?.[0]) { results.push({ notification_id: job.notification_id, outcome: 'skipped_or_needs_review' }); continue; }
          job = prepared[0];
        }
        if (!['https://us1.platform.bird.com', 'https://eu1.platform.bird.com'].includes(job.api_host)) {
          await finish('needs_review', null, 'Invalid frozen Bird host'); continue;
        }
        let response: Response;
        const polling = Boolean(job.provider_message_id);
        try {
          response = await fetcher(`${job.api_host}/v1/email/messages${polling ? '/' + encodeURIComponent(job.provider_message_id) : ''}`, {
            method: polling ? 'GET' : 'POST',
            headers: { Authorization: `Bearer ${deps.apiKey}`, ...(polling ? {} : {
              'Content-Type': 'application/json', 'Idempotency-Key': `sygkro-shortage/${job.notification_id}`,
            }) },
            ...(polling ? {} : { body: job.request_body }), signal: AbortSignal.timeout(15000),
          });
        } catch {
          await finish('retry', null, polling ? 'Bird status request timed out/unavailable' : 'Bird send outcome unknown; retry the frozen request within the safety window');
          continue;
        }
        let provider: any;
        try { provider = await response.json(); } catch { provider = null; }
        if (!response.ok) {
          const code = provider?.error?.code ?? provider?.code;
          const transient = response.status === 429 || response.status >= 500 ||
            (response.status === 409 && code !== 'E01005') || (polling && response.status === 404);
          await finish(transient ? 'retry' : polling ? 'needs_review' : 'failed', null,
            birdErrorSummary(response.status, provider, response.headers.get('X-Request-Id')));
          continue;
        }
        if (!provider || typeof provider.id !== 'string' || !provider.id ||
          (polling && provider.id !== job.provider_message_id)) {
          await finish('needs_review', null, 'Bird returned success without a verifiable message ID; reconcile before resending'); continue;
        }
        const expected = JSON.parse(job.request_body).to.length;
        const outcome = deliveryOutcome(provider, expected);
        await finish(outcome, provider, outcome === 'failed' ? 'Bird reports delivery failure for one or more recipients; inspect provider status' : null);
      }
      return respond({ success: true, ...(onlyId ? { notification_id: onlyId } : {}), results,
        eligible_recipients: scan.eligible_recipients,
        ...(scan.eligible_recipients === 0 ? { warning: 'No active manager/admin with a verified, unbanned Supabase Auth email is eligible. No new shortage recipients were queued.' } : {}),
        message: 'Acceptance is not delivery. Check persisted status after the next scheduled poll.' });
    } catch {
      return respond({ error: 'Notification processing failed. Verify migrations/configuration and inspect the persisted queue; do not manually resend an unresolved notification.' }, 503);
    }
  };
}
