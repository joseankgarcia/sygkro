import { createClient, SupabaseClient } from '@supabase/supabase-js';

// Retrieve from Vite environment variables
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
  supabaseAnonKey &&
  supabaseUrl.startsWith('https://') &&
  !supabaseUrl.includes('your-project')
);

let cachedClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) {
    return null;
  }
  if (!cachedClient) {
    cachedClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return cachedClient;
}

export async function checkSupabaseConnection(): Promise<{
  connected: boolean;
  message: string;
  url?: string;
}> {
  if (!isSupabaseConfigured) {
    return {
      connected: false,
      message: 'Supabase credentials not set in environment (using local high-fidelity offline store).',
      url: supabaseUrl || undefined,
    };
  }

  try {
    const client = getSupabaseClient();
    if (!client) throw new Error('Client creation failed');
    
    // Quick probe query to check connectivity
    const { error } = await client.from('organizations').select('id').limit(1);
    if (error) {
      // If table doesn't exist yet, it's still connected to Supabase
      if (error.code === '42P01') {
        return {
          connected: true,
          message: 'Connected to Supabase! (Database tables need migration schema from supabase/migrations).',
          url: supabaseUrl,
        };
      }
      return {
        connected: false,
        message: `Supabase error: ${error.message}`,
        url: supabaseUrl,
      };
    }

    return {
      connected: true,
      message: 'Successfully connected to Supabase PostgreSQL & Auth.',
      url: supabaseUrl,
    };
  } catch (err: any) {
    return {
      connected: false,
      message: err?.message || 'Failed to reach Supabase',
      url: supabaseUrl,
    };
  }
}
