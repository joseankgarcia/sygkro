// Kept separate from the Deno entry point so authorization can be tested in Node.
import type { SupabaseClient } from '@supabase/supabase-js';
type Client = SupabaseClient;
interface Dependencies {
  createClient: (url: string, key: string, options?: any) => Client;
  url: string;
  publicKey: string;
  adminKey: string;
}

const columns = 'user_id,email,display_name,role_code,is_active,created_at,updated_at,role_updated_at,role_updated_by,updated_by';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};
const response = (status: number, data: unknown) => new Response(JSON.stringify(data), {
  status, headers: { ...cors, 'Content-Type': 'application/json' },
});

export function createAdminUsersHandler(deps: Dependencies) {
  return async (request: Request): Promise<Response> => {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'POST') return response(405, { error: 'Method not allowed.' });
    const authorization = request.headers.get('Authorization') ?? '';
    if (!/^Bearer \S+$/i.test(authorization)) return response(401, { error: 'Authentication required.' });
    if (!deps.url || !deps.publicKey || !deps.adminKey) return response(503, { error: 'User management is not configured.' });

    try {
      // This client always uses the caller JWT: all application reads and writes retain RLS.
      const caller = deps.createClient(deps.url, deps.publicKey, {
        global: { headers: { Authorization: authorization } },
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const auth = await caller.auth.getUser(authorization.replace(/^Bearer /i, ''));
      if (auth.error || !auth.data.user) return response(401, { error: 'Invalid or expired session.' });
      const access = await caller.from('current_user_access').select('user_id,is_active,permissions').maybeSingle();
      if (access.error) return response(503, { error: 'Unable to verify account permissions.' });
      if (!access.data || access.data.user_id !== auth.data.user.id || access.data.is_active !== true ||
          !access.data.permissions?.includes('iam.read')) {
        return response(403, { error: 'User management access denied.' });
      }

      let body: Record<string, any>;
      try { body = await request.json(); } catch { return response(400, { error: 'Invalid JSON.' }); }
      if (!body || typeof body !== 'object' || Array.isArray(body)) return response(400, { error: 'Invalid request.' });
      if (body.action === 'update') {
        if (!access.data.permissions.includes('iam.manage')) return response(403, { error: 'Account modification denied.' });
        if (typeof body.userId !== 'string' || !uuid.test(body.userId)) return response(400, { error: 'Invalid user ID.' });
        const changes: Record<string, string | boolean> = {};
        if (body.role !== undefined) {
          if (typeof body.role !== 'string') return response(400, { error: 'Invalid role.' });
          const role = await caller.from('app_roles').select('role_code').eq('role_code', body.role).maybeSingle();
          if (role.error) throw role.error;
          if (!role.data) return response(400, { error: 'Unknown application role.' });
          changes.role_code = body.role;
        }
        if (body.isActive !== undefined) {
          if (typeof body.isActive !== 'boolean') return response(400, { error: 'Invalid account status.' });
          changes.is_active = body.isActive;
        }
        if (!Object.keys(changes).length) return response(400, { error: 'No account changes supplied.' });
        // The existing database trigger stamps actor/date, audits changes, and protects the final admin.
        const result = await caller.from('app_users').update(changes).eq('user_id', body.userId).select(columns).maybeSingle();
        if (result.error) {
          if (result.error.message.includes('final active administrator')) {
            return response(409, { error: 'The final active administrator cannot be removed or disabled.' });
          }
          return response(403, { error: 'Account update rejected by database authorization or validation.' });
        }
        if (!result.data) return response(404, { error: 'Account unavailable or update not permitted.' });
        return response(200, { user: result.data });
      }

      if (body.action !== 'list' && body.action !== 'detail') return response(400, { error: 'Unknown action.' });
      const detail = body.action === 'detail';
      if (detail && (typeof body.userId !== 'string' || !uuid.test(body.userId))) return response(400, { error: 'Invalid user ID.' });
      const page = body.page ?? 1;
      const pageSize = 25;
      if (!Number.isSafeInteger(page) || page < 1 || page > 100000) return response(400, { error: 'Invalid page.' });
      let query = caller.from('app_users').select(columns, { count: 'exact' });
      if (detail) query = query.eq('user_id', body.userId);
      if (body.role) {
        if (typeof body.role !== 'string' || !/^[a-z_]+$/.test(body.role)) return response(400, { error: 'Invalid role filter.' });
        query = query.eq('role_code', body.role);
      }
      if (body.status) {
        if (!['active', 'disabled'].includes(body.status)) return response(400, { error: 'Invalid status filter.' });
        query = query.eq('is_active', body.status === 'active');
      }
      if (body.search) {
        if (typeof body.search !== 'string' || body.search.length > 200) return response(400, { error: 'Invalid search.' });
        // Avoid injecting PostgREST filter syntax; match safe name/email fragments literally.
        const search = body.search.replace(/[^\p{L}\p{N}@ .+_-]/gu, '').replace(/[_%]/g, '').trim();
        if (search) query = query.or(`display_name.ilike.%${search}%,email.ilike.%${search}%`);
      }
      const sort = body.sort ?? 'created_at';
      if (!['display_name', 'email', 'role_code', 'is_active', 'created_at', 'role_updated_at'].includes(sort)) {
        return response(400, { error: 'Invalid sort field.' });
      }
      for (const [field, column] of [['createdAfter', 'created_at'], ['roleUpdatedAfter', 'role_updated_at']]) {
        if (body[field]) {
          if (typeof body[field] !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body[field]) || !Number.isFinite(Date.parse(body[field]))) {
            return response(400, { error: 'Invalid date filter.' });
          }
          query = query.gte(column, body[field]);
        }
      }
      query = query.order(sort, { ascending: body.ascending === true, nullsFirst: false })
        .order('user_id', { ascending: true }).range(detail ? 0 : (page - 1) * pageSize, detail ? 0 : page * pageSize - 1);
      const result = await query;
      if (result.error) throw result.error;
      if (detail && !result.data?.length) return response(404, { error: 'Account not found.' });

      // Instantiate the privileged client only after fresh caller authorization.
      // It is used exclusively for Auth metadata, never for application writes.
      const admin = deps.createClient(deps.url, deps.adminKey, { auth: { persistSession: false, autoRefreshToken: false } });
      const users = await Promise.all((result.data ?? []).map(async (row) => {
        const authUser = await admin.auth.admin.getUserById(row.user_id);
        if (authUser.error && authUser.error.status !== 404) throw authUser.error;
        const user = authUser.data.user;
        return {
          ...row,
          auth_available: Boolean(user),
          auth_created_at: user?.created_at ?? null,
          last_sign_in_at: user?.last_sign_in_at ?? null,
          email_confirmed_at: user?.email_confirmed_at ?? null,
          // Provider names are allowlisted; raw metadata and identities are never returned.
          providers: (user?.identities ?? []).map((identity) => identity.provider),
        };
      }));
      const roles = await caller.from('app_roles').select('role_code,role_name').order('role_rank', { ascending: false });
      if (roles.error) throw roles.error;
      let history = null;
      if (detail && access.data.permissions.includes('audit.read')) {
        const audit = await caller.from('audit_log').select('audit_id,operation,actor_id,changed_at,old_data,new_data')
          .eq('table_schema', 'public').eq('table_name', 'app_users').eq('record_id', body.userId)
          .order('changed_at', { ascending: false }).limit(50);
        if (audit.error) throw audit.error;
        history = (audit.data ?? []).map((entry) => ({
          audit_id: String(entry.audit_id), operation: entry.operation, actor_id: entry.actor_id, changed_at: entry.changed_at,
          previous_role: entry.old_data?.role_code ?? null, role: entry.new_data?.role_code ?? null,
          previous_active: entry.old_data?.is_active ?? null, is_active: entry.new_data?.is_active ?? null,
        }));
      }
      return response(200, { users, roles: roles.data, total: result.count ?? 0, page, pageSize, history });
    } catch {
      return response(503, { error: 'User management is unavailable. Check the Edge Function configuration and Supabase connection.' });
    }
  };
}
