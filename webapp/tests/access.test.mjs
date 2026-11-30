import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { transform } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const require = createRequire(import.meta.url);
async function load(path, stubs) {
  const source = await readFile(new URL(path, import.meta.url), 'utf8');
  const bundle = await transform(source, { loader: 'tsx', format: 'cjs', jsx: 'transform' });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', bundle.code)((name) => stubs[name] ?? require(name), module, module.exports);
  return module.exports;
}
const storeStub = { useInventoryStore: () => globalThis.__accessTestStore };
const componentStub = new Proxy({}, { get: () => () => null });
const { DashboardLayout } = await load('../src/components/layout/DashboardLayout.tsx', {
  '@/lib/supabase/inventoryPersistence': await load('../src/lib/supabase/inventoryPersistence.ts', {}),
  '@/lib/store/inventoryStore': storeStub,
  './DashboardSidebar': componentStub, './DashboardHeader': componentStub,
  '@/components/search/GlobalSearchModal': componentStub,
  '@/components/scanner/BarcodeScannerModal': componentStub,
  '@/components/pwa/OfflineBanner': componentStub,
});
const { UsersPage } = await load('../src/pages/dashboard/UsersPage.tsx', {
  '@/lib/store/inventoryStore': storeStub,
  '@/lib/supabase/adminUsers': { adminUsers() { throw new Error('Unauthorized directory request'); } },
});
function store(role, permissions = [], overrides = {}) {
  globalThis.__accessTestStore = {
    currentUser: { id: 'signed-in-user', role, status: 'active' },
    products: [], isLoaded: true, hasPermission: (code) => permissions.includes(code),
    reloadInventory: async () => {}, signOut: async () => {}, ...overrides,
  };
}
function renderLayout(route) {
  return renderToStaticMarkup(React.createElement(DashboardLayout, { currentRoute: route, onNavigate() {} }, 'PRIVATE CONTENT'));
}

test('direct user-management routes and page render deny manager and guest', () => {
  for (const role of ['manager', 'guest', 'server']) {
    store(role, ['inventory.read']);
    const html = renderLayout('/dashboard/users');
    assert.ok(html.includes('Access denied'));
    assert.ok(!html.includes('PRIVATE CONTENT'));
    const page = renderToStaticMarkup(React.createElement(UsersPage, { onNavigate() {} }));
    assert.ok(page.includes('Access denied'));
    assert.ok(!page.includes('Email'));
  }
});

test('administrative routes use permissions instead of the role label', () => {
  for (const [route, permission] of [['/dashboard/users', 'iam.read'], ['/dashboard/settings', 'iam.manage'], ['/dashboard/audit', 'audit.read']]) {
    store('admin');
    assert.ok(!renderLayout(route).includes('PRIVATE CONTENT'));
    store('admin', [permission]);
    assert.ok(renderLayout(route).includes('PRIVATE CONTENT'));
  }
});
test('server cannot open product/unit editors, IAM, settings or audit via direct routes', () => {
  store('server', ['inventory.read', 'inventory.receive', 'inventory.issue', 'inventory.count', 'inventory.transfer']);
  for (const route of ['/dashboard/inventory/new', '/dashboard/inventory/edit/p~south~2', '/dashboard/users', '/dashboard/settings', '/dashboard/audit']) {
    assert.ok(renderLayout(route).includes('Access denied'), route);
  }
  assert.ok(renderLayout('/dashboard/inventory').includes('PRIVATE CONTENT'));
  assert.ok(renderLayout('/dashboard/transfers').includes('PRIVATE CONTENT'));
});

test('missing and disabled application accounts cannot render inventory', () => {
  for (const user of [{ id: '', status: 'active' }, { id: 'disabled', status: 'suspended' }]) {
    store('guest', [], { currentUser: user });
    assert.ok(!renderLayout('/dashboard/inventory').includes('PRIVATE CONTENT'));
  }
  store('guest', [], { isLoaded: false });
  assert.ok(!renderLayout('/dashboard/inventory').includes('PRIVATE CONTENT'));
});

test('authenticated manager and guest retain inventory route access', () => {
  for (const role of ['manager', 'guest', 'server']) {
    store(role, ['inventory.read']);
    assert.ok(renderLayout('/dashboard/inventory').includes('PRIVATE CONTENT'));
  }
});

const { InventoryStoreProvider, useInventoryStore } = await load('../src/lib/store/inventoryStore.tsx', {
  '@/lib/supabase/inventoryPersistence': await load('../src/lib/supabase/inventoryPersistence.ts', {}),
  '@/lib/supabase/client': {
    getSupabaseClient: () => globalThis.__authTestClient,
    isSupabaseConfigured: true,
    supabaseConfigurationError: 'Supabase unavailable',
  },
  '@/lib/validation/csv': await load('../src/lib/validation/csv.ts', {}),
  '@/lib/validation/schemas': await load('../src/lib/validation/schemas.ts', {}),
});
function captureStore(client) {
  globalThis.__authTestClient = client;
  let captured;
  function Capture() { captured = useInventoryStore(); return null; }
  renderToStaticMarkup(React.createElement(InventoryStoreProvider, null, React.createElement(Capture)));
  return captured;
}

test('store exposes sign-out without any account impersonation or local role editor', async () => {
  let calls = 0;
  const captured = captureStore({ auth: { signOut: async () => { ++calls; return { error: null }; } } });
  assert.equal(captured.switchUser, undefined);
  assert.equal(captured.updateUserRole, undefined);
  await captured.signOut();
  assert.equal(calls, 1, 'sign-out must call Supabase Auth');
});

test('sign-out failures propagate so UI cannot report a successful account switch', async () => {
  const captured = captureStore({ auth: { signOut: async () => ({ error: new Error('Network unavailable') }) } });
  await assert.rejects(captured.signOut(), /Network unavailable/);
});

test('inventory loading requests only the authenticated user, never the directory', async () => {
  const queries = [];
  const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const client = {
    auth: { getSession: async () => ({ data: { session: { user: { id } } }, error: null }) },
    from(table) {
      const calls = [];
      queries.push({ table, calls });
      const result = { data: table === 'current_user_access' ? { user_id: id, is_active: true, role_code: 'guest', permissions: ['inventory.read'] } : [], error: null };
      const query = { select: () => query, order: () => query, range: () => query, eq: (...args) => { calls.push(args); return query; }, maybeSingle: async () => result, then: (resolve) => Promise.resolve(result).then(resolve) };
      return query;
    },
    schema() { return this; },
  };
  const captured = captureStore(client);
  await captured.reloadInventory();
  assert.deepEqual(queries.find((q) => q.table === 'app_users').calls, [['user_id', id]]);
});
