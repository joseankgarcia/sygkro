import { createClient } from 'npm:@supabase/supabase-js@2.117.1';
import { createAdminUsersHandler } from './handler.ts';

Deno.serve(createAdminUsersHandler({
  createClient,
  url: Deno.env.get('SUPABASE_URL') ?? '',
  publicKey: Deno.env.get('SUPABASE_ANON_KEY') ?? '',
  adminKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
}));
