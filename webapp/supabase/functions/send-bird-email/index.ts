import { createClient } from 'npm:@supabase/supabase-js@2.117.1';
import { createBirdEmailHandler } from './handler.ts';

Deno.serve(createBirdEmailHandler({
  createClient,
  url: Deno.env.get('SUPABASE_URL') ?? '',
  serviceKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  apiKey: Deno.env.get('BIRD_API_KEY')?.trim() ?? '',
  fromEmail: Deno.env.get('BIRD_FROM_EMAIL')?.trim() ?? '',
  workerToken: Deno.env.get('SHORTAGE_WORKER_TOKEN') ?? '',
}));
