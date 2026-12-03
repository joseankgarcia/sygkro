import { getSupabaseClient } from './client';

export async function getHomeDestination(): Promise<'/' | '/login' | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return '/login';

  try {
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error && error.name !== 'AuthSessionMissingError' && ![400, 401, 403].includes(error.status ?? 0)) {
      return null;
    }
    if (error || !user) {
      try { await supabase.auth.signOut({ scope: 'local' }); } catch { /* Navigation still requires sign-in. */ }
      return '/login';
    }
    return '/';
  } catch {
    return null;
  }
}
