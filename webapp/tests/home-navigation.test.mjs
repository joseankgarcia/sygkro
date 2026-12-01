import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { transform } from 'esbuild';

const source = await readFile(new URL('../src/lib/supabase/homeNavigation.ts', import.meta.url), 'utf8');
const bundle = await transform(source, { loader: 'ts', format: 'cjs' });
const module = { exports: {} };
let client = null;
new Function('require', 'module', 'exports', bundle.code)(
  () => ({ getSupabaseClient: () => client }), module, module.exports
);
const { getHomeDestination } = module.exports;

test('home logo sends an authenticated user to the dashboard overview', async () => {
  client = { auth: { getUser: async () => ({ data: { user: { id: 'active-user' } }, error: null }) } };
  assert.equal(await getHomeDestination(), '/');
});

test('home logo sends a missing session to login', async () => {
  client = null;
  assert.equal(await getHomeDestination(), '/login');
  let scope;
  client = { auth: {
    getUser: async () => ({ data: { user: null }, error: { name: 'AuthSessionMissingError' } }),
    signOut: async (options) => { scope = options.scope; return { error: null }; },
  } };
  assert.equal(await getHomeDestination(), '/login');
  assert.equal(scope, 'local');
});

test('home logo clears an invalid session and requires login', async () => {
  let signedOut = false;
  client = { auth: {
    getUser: async () => ({ data: { user: null }, error: { name: 'AuthApiError', status: 401 } }),
    signOut: async () => { signedOut = true; return { error: null }; },
  } };
  assert.equal(await getHomeDestination(), '/login');
  assert.equal(signedOut, true);
});

test('home logo waits through session verification and keeps a refreshed valid session', async () => {
  let resolve;
  client = { auth: { getUser: () => new Promise((done) => { resolve = done; }) } };
  const destination = getHomeDestination();
  resolve({ data: { user: { id: 'refreshed-user' } }, error: null });
  assert.equal(await destination, '/');
});

test('home logo does not force reauthentication on a transient verification failure', async () => {
  client = { auth: {
    getUser: async () => ({ data: { user: null }, error: { name: 'AuthRetryableFetchError', status: 503 } }),
    signOut: () => { throw new Error('must not sign out'); },
  } };
  assert.equal(await getHomeDestination(), null);
});
