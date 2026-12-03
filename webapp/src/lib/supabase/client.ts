import { createClient, SupabaseClient } from '@supabase/supabase-js';

// Retrieve from Vite environment variables
const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const supabaseAnonKey = (
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY || ''
).trim();

export const supabaseConfigurationError =
  'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY (or VITE_SUPABASE_ANON_KEY) in the build environment, then rebuild the app.';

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
      message: supabaseConfigurationError,
      url: supabaseUrl || undefined,
    };
  }

  try {
    const client = getSupabaseClient();
    if (!client) throw new Error('Client creation failed');
    
    // Quick probe query to check connectivity
    const { error } = await client.schema('public').from('inventory_current').select('product_id').limit(1);
    if (error) {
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
