import { getSupabaseClient } from './client';

export interface ManagedUser {
  user_id: string;
  email: string | null;
  display_name: string;
  role_code: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  role_updated_at: string | null;
  role_updated_by: string | null;
  updated_by: string | null;
  auth_available: boolean;
  auth_created_at: string | null;
  last_sign_in_at: string | null;
  email_confirmed_at: string | null;
  providers: string[];
}

export interface UserHistory {
  audit_id: string;
  operation: string;
  actor_id: string | null;
  changed_at: string;
  previous_role: string | null;
  role: string | null;
  previous_active: boolean | null;
  is_active: boolean | null;
}

export interface UserDirectory {
  users: ManagedUser[];
  roles: { role_code: string; role_name: string }[];
  total: number;
  page: number;
  pageSize: number;
  history: UserHistory[] | null;
}

export async function adminUsers<T = UserDirectory>(body: Record<string, unknown>): Promise<T> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { data, error } = await client.functions.invoke('admin-users', { body });
  if (error) {
    let message = 'User management is unavailable. Deploy the admin-users Edge Function and verify your permissions.';
    if (error.context instanceof Response) {
      try { message = (await error.context.json()).error || message; } catch { /* Preserve the actionable fallback. */ }
    }
    throw new Error(message);
  }
  return data as T;
}

export function formatAccountDate(value: string | null | undefined, empty = 'Unavailable') {
  if (!value) return empty;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Unavailable' : date.toLocaleString();
}
