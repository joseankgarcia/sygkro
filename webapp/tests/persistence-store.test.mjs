import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { transform } from 'esbuild';
import React from 'react';

const require = createRequire(import.meta.url);
async function compile(path, stubs = {}) {
  const source = await readFile(new URL(path, import.meta.url), 'utf8');
  const compiled = await transform(source, { loader: 'tsx', format: 'cjs', jsx: 'transform' });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', compiled.code)(name => stubs[name] ?? require(name), module, module.exports);
  return module.exports;
}
const persistence = await compile('../src/lib/supabase/inventoryPersistence.ts');

// Run actual provider callbacks with deterministic state, without effects,
// browser/network access, React internals, or any database mutation.
function hookHost(seed = {}) {
  const state = { ...seed }, refs = [];
  let stateIndex = 0, refIndex = 0;
  const hooks = { ...React,
    useState(initial) {
      const index = stateIndex++;
      if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial;
      return [state[index], value => { state[index] = typeof value === 'function' ? value(state[index]) : value; }];
    },
    useRef(initial) { return refs[refIndex++] ??= { current: initial }; },
    useEffect() {}, useCallback(callback) { return callback; },
  };
  return { hooks, state, render(Component, props) { stateIndex = 0; refIndex = 0; return Component(props); } };
}
async function fixture(role = 'manager', pageCap = Infinity) {
  const permissions = role === 'server' ? ['inventory.read', 'inventory.history', 'inventory.count', 'inventory.receive', 'inventory.issue', 'inventory.adjust', 'inventory.transfer', 'products.read', 'locations.read']
    : role === 'guest' ? ['inventory.read', 'products.read', 'locations.read']
    : ['inventory.read', 'inventory.history', 'products.read', 'products.write', 'inventory.count', 'inventory.receive', 'inventory.issue', 'inventory.transfer', 'locations.read', ...(role === 'admin' ? ['products.archive', 'locations.manage'] : [])];
  const positions = [
    { id: 'p', name: 'Cups', sku: 'CUP', quantity: 10, location_id: 'north', uom_id: 1, status: 'active' },
    { id: 'p', name: 'Cups', sku: 'CUP', quantity: 2.5, location_id: 'south', uom_id: 2, status: 'active' },
  ];
  const host = hookHost({ 1: permissions, 3: { id: 'user', role, status: 'active' }, 7: positions, 11: true });
  const calls = []; let failReads = false;
  const tables = {
    products: [{ product_id: 'p', product_name: 'Cups', sku: 'CUP', barcode: '123', description: 'Catalogue description', default_uom_id: 1, is_active: true, lifecycle_status: 'active', cost: 1.25, selling_price: 2.5, notes: 'Keep dry', reorder_level: 10, reorder_quantity: 20 }],
    inventory_current: positions.map(p => ({ product_id: p.id, inventory_level_id: p.location_id, location_id: p.location_id, uom_id: p.uom_id, product_active: true, quantity_on_hand: p.quantity })),
    units_of_measure: [{ uom_id: 1, code: 'CASE', name: 'Case' }, { uom_id: 2, code: 'EACH', name: 'Each' }],
    locations: [{ location_id: 'north', location_name: 'North', location_code: 'N', is_active: true, address: 'Dock 1' }, { location_id: 'south', location_name: 'South', location_code: 'S', is_active: true }],
    location_paths: [], categories: [], inventory_events: [], app_users: [{ user_id: 'user', role_code: role }],
  };
  const client = {
    auth: { getSession: async () => ({ data: { session: { user: { id: 'user' } } }, error: null }) },
    from(table) {
      let mutation = false, start = 0, end = Infinity;
      const result = () => ({ error: failReads && table === 'inventory_current' ? new Error('Read unavailable') : null,
        data: mutation ? { event_id: 'event' } : table === 'current_user_access'
          ? { user_id: 'user', role_code: role, is_active: true, permissions } : (tables[table] ?? []).slice(start, Math.min(end + 1, start + pageCap)) });
      const query = {
        select() { return query; }, order() { return query; },
        range(a, b) { start = a; end = b; calls.push({ read: table, start, end }); return query; }, eq() { return query; },
        insert(payload) { mutation = true; calls.push({ table, insert: payload }); return query; },
        update(payload) { mutation = true; calls.push({ table, update: payload }); return query; },
        single: async () => result(), maybeSingle: async () => result(),
        then(resolve, reject) { return Promise.resolve(result()).then(resolve, reject); },
      }; return query;
    },
    rpc(name, args) { calls.push({ rpc: name, args }); return Promise.resolve({ data: name === 'save_product_with_inventory' ? { product_id: 'p', location_id: 'south', uom_id: 2 } : 'event', error: null }); },
  };
  const { InventoryStoreProvider } = await compile('../src/lib/store/inventoryStore.tsx', {
    react: host.hooks, '@/lib/supabase/inventoryPersistence': persistence,
    '@/lib/supabase/client': { getSupabaseClient: () => client, isSupabaseConfigured: true, supabaseConfigurationError: 'Not configured' },
  });
  return { render: () => host.render(InventoryStoreProvider, { children: null }).props.value, calls, tables, failReads(value) { failReads = value; } };
}

test('manager archive/location writes and guest product/category/inventory writes fail closed', async () => {
  for (const role of ['manager', 'guest']) {
    const f = await fixture(role); const store = f.render();
    for (const result of [await store.archiveProduct('p'), await store.deleteProduct('p'), await store.addLocation({ name: 'New', code: 'NEW' }), await store.deleteLocation('north')]) {
      assert.equal(result.success, false); assert.match(result.error, /Permission denied/);
    }
    if (role === 'guest') {
      assert.equal((await store.addCategory({ name: 'Paper' })).success, false);
      assert.equal((await store.addProduct({})).success, false);
      assert.equal((await store.recordMovement({ product_id: 'p', location_id: 'south', uom_id: 2, movement_type: 'stock_in', quantity: 1, reason: 'Delivery' })).success, false);
    }
    assert.deepEqual(f.calls, []);
  }
});
test('the actual store targets the second position and replaces state with database reads', async () => {
  const f = await fixture();
  assert.equal((await f.render().recordMovement({
    product_id: 'p', location_id: 'south', uom_id: 2, movement_type: 'stock_in',
    quantity: 0.125, reason: 'Delivery', reason_code: 'receiving',
  })).success, true);
  assert.equal(f.calls[0].rpc, 'record_inventory_movement');
  assert.equal(f.calls[0].args.p_location_id, 'south'); assert.equal(f.calls[0].args.p_uom_id, 2);
  const refreshed = f.render();
  assert.equal(refreshed.products[1].quantity, 2.5, 'Use authoritative response, not optimistic arithmetic');
  assert.equal(refreshed.products[1].description, 'Catalogue description');
  assert.equal(refreshed.products[1].notes, 'Keep dry'); assert.equal(refreshed.products[1].reorder_level, 10);
  assert.equal(refreshed.locations[0].address, 'Dock 1');
});
test('the store exposes persisted audit metadata and absolute physical counts', async () => {
  const f = await fixture();
  f.tables.inventory_events.push({
    event_id: 'count-event', product_id: 'p', location_id: 'south', uom_id: 2,
    event_type: 'COUNT', quantity_delta: -1.5, counted_quantity: 2.5,
    quantity_before: 4, quantity_after: 2.5, inventory_date: '2026-11-29',
    recorded_at: '2026-11-30T12:00:00Z', recorded_by: 'user',
    reason_code: 'correction', source: 'manual_ui', notes: 'Corrected count',
    product_name_snapshot: 'Cups at count time', recorded_by_initials: 'TS',
    reference: 'COUNT-12', counted_by_name: 'Taylor', reverses_event_id: 'old-event',
  });
  await f.render().reloadInventory();
  const movement = f.render().movements.find(event => event.id === 'count-event');
  assert.equal(movement.quantity, 1.5, 'Movement quantity reflects the balance delta');
  assert.equal(movement.counted_quantity, 2.5, 'The physically entered count remains available');
  assert.equal(movement.quantity_before, 4);
  assert.equal(movement.quantity_after, 2.5);
  assert.equal(movement.product_name, 'Cups at count time');
  assert.equal(movement.recorded_by_initials, 'TS');
  assert.equal(movement.inventory_date, '2026-11-29');
  assert.equal(movement.source, 'manual_ui');
  assert.equal(movement.reason_code, 'correction');
  assert.equal(movement.counted_by_name, 'Taylor');
  assert.equal(movement.reverses_event_id, 'old-event');
  assert.equal(movement.performed_by, 'user');
});
test('server retains stock access while metadata, units, deletion and IAM permissions are absent', async () => {
  const f = await fixture('server');
  let store = f.render();
  for (const permission of ['products.write', 'products.archive', 'locations.manage', 'iam.read', 'iam.manage', 'audit.read']) {
    assert.equal(store.hasPermission(permission), false, permission);
  }
  for (const result of [await store.addProduct({}), await store.updateProduct('p~south~2', { unit: 'NEW_UNIT' }),
    await store.deleteProduct('p'), await store.archiveProduct('p'), await store.addCategory({ name: 'New' }),
    await store.deleteCategory('cat'), await store.addLocation({ name: 'New', code: 'NEW' }), await store.deleteLocation('south'),
    store.addSupplier({ name: 'New' }), store.updateSupplier('supplier', { name: 'New' }), store.deleteSupplier('supplier')]) {
    assert.equal(result.success, false);
  }
  assert.deepEqual(f.calls, [], 'Denied actions must never reach Supabase or mutate compatibility state');
  for (const movement_type of ['stock_in', 'stock_out', 'adjustment']) {
    const result = await store.recordMovement({
      product_id: 'p', location_id: 'south', uom_id: 2, movement_type,
      quantity: movement_type === 'adjustment' ? 0 : 0.125,
      reason: 'Server stock operation',
      reason_code: movement_type === 'adjustment' ? 'physical_count' : movement_type === 'stock_in' ? 'receiving' : 'issue',
    });
    assert.equal(result.success, true, result.error);
    store = f.render();
  }
  assert.equal((await store.initiateTransfer({
    product_id: 'p', source_location_id: 'south', destination_location_id: 'north',
    uom_id: 2, quantity: 0.125, reason: 'Moving stock to another warehouse',
  })).success, true);
  assert.equal(f.render().currentUser.role, 'server', 'Role normalization must not fall back to viewer');
});
test('mismatched positions and ambiguous product edits cannot fall back to the first product', async () => {
  const f = await fixture(); const store = f.render();
  assert.equal((await store.recordMovement({
    product_id: 'p', location_id: 'south', uom_id: 1, movement_type: 'stock_in',
    quantity: 1, reason: 'Delivery', reason_code: 'receiving',
  })).success, false);
  assert.equal((await store.updateProduct('p', { name: 'Updated' })).success, false);
  assert.deepEqual(f.calls, []);
});
test('post-commit read failure blocks new writes until a successful authoritative reload', async () => {
  const f = await fixture(); const store = f.render(); f.failReads(true);
  const request = {
    product_id: 'p', location_id: 'south', uom_id: 2, movement_type: 'stock_in',
    quantity: 1, reason: 'Delivery', reason_code: 'receiving',
  };
  const result = await store.recordMovement(request);
  assert.equal(result.success, true); assert.match(result.warning, /Saved to Supabase/);
  assert.equal((await store.recordMovement(request)).success, false);
  assert.equal((await f.render().recordMovement(request)).success, false);
  assert.equal(f.calls.filter(c => c.rpc === 'record_inventory_movement').length, 1);
  f.failReads(false); await store.reloadInventory();
  assert.equal((await f.render().recordMovement(request)).success, true);
});
test('catalogue-only products persist in reads and guests do not query unauthorized history', async () => {
  const f = await fixture('guest');
  f.tables.products.push({ product_id: 'empty', product_name: 'Zero stock', default_uom_id: 1, is_active: true });
  await f.render().reloadInventory();
  assert.ok(f.render().products.some(p => p.id === 'empty' && p.quantity === 0));
  assert.ok(!f.calls.some(c => c.read === 'inventory_events'));
});
test('paged authoritative reads do not truncate the catalogue at the first page', async () => {
  const f = await fixture('guest');
  for (let i = 0; i < 501; i++) f.tables.products.push({ product_id: `extra-${i}`, product_name: 'Empty', default_uom_id: 1, is_active: true });
  await f.render().reloadInventory();
  assert.ok(f.calls.some(c => c.read === 'products' && c.start === 500));
  assert.ok(f.render().products.some(p => p.id === 'extra-500'));
});
test('pending-transfer compatibility handlers report unsupported operations without local mutations', async () => {
  const f = await fixture(); const store = f.render();
  assert.equal((await store.completeTransfer('transfer')).success, false);
  assert.equal((await store.cancelTransfer('transfer')).success, false); assert.deepEqual(f.calls, []);
});
test('authoritative reads respect a project API row cap below the requested page size', async () => {
  const f = await fixture('guest', 100);
  for (let i = 0; i < 201; i++) f.tables.products.push({ product_id: `capped-${i}`, product_name: 'Empty', default_uom_id: 1, is_active: true });
  await f.render().reloadInventory();
  assert.ok(f.calls.some(c => c.read === 'products' && c.start === 100));
  assert.ok(f.render().products.some(p => p.id === 'capped-200'));
});

function findForm(node) {
  if (!node) return;
  if (Array.isArray(node)) return node.map(findForm).find(Boolean);
  if (node.type === 'form') return node;
  return findForm(node.props?.children);
}
for (const [page, kind] of [['CategoriesPage', 'category'], ['LocationsPage', 'location']]) {
  test(`${kind} forms await database failure, retain the form and expose the existing error state`, async () => {
    let release;
    const pending = new Promise(resolve => { release = resolve; });
    const host = hookHost({ 0: false, 1: true, 2: null, 3: 'Paper', 4: kind === 'category' ? 'Dry' : 'PAPER' });
    const store = { categories: [], locations: [], products: [], currentUser: { role: 'admin' }, hasPermission: () => true,
      addCategory: () => pending, addLocation: () => pending };
    const exports = await compile(`../src/pages/dashboard/${page}.tsx`, { react: host.hooks, '@/lib/store/inventoryStore': { useInventoryStore: () => store } });
    const render = () => host.render(exports[page], { onNavigate() {} });
    const promise = findForm(render()).props.onSubmit({ preventDefault() {} });
    assert.equal(host.state[1], true, 'Keep modal open while the request is pending');
    release({ success: false, error: '42501: Permission denied' }); await promise;
    assert.ok(findForm(render()), 'Do not close the form after a failed write');
    assert.ok(Object.values(host.state).includes('42501: Permission denied'));
  });
}
test('product form awaits the write before navigation and preserves entered fields on failure', async () => {
  let release; const pending = new Promise(resolve => { release = resolve; }); const navigation = [];
  const draft = { name: 'Cups', sku: 'CUP', unit: 'EACH', quantity: 0, cost: 0, selling_price: 0, reorder_level: 10, reorder_quantity: 20, status: 'active' };
  const host = hookHost({ 0: draft });
  const store = { products: [], categories: [], suppliers: [], locations: [], currentUser: { role: 'admin', first_name: 'Admin' }, hasPermission: () => true, addProduct: () => pending };
  const { ProductFormPage } = await compile('../src/pages/dashboard/ProductFormPage.tsx', { react: host.hooks,
    '@/lib/store/inventoryStore': { useInventoryStore: () => store }, '@/lib/supabase/inventoryPersistence': persistence,
    '@/lib/validation/schemas': await compile('../src/lib/validation/schemas.ts') });
  const props = { onNavigate: path => navigation.push(path) };
  const promise = findForm(host.render(ProductFormPage, props)).props.onSubmit({ preventDefault() {} });
  assert.deepEqual(navigation, []);
  release({ success: false, error: 'PGRST202: migration missing' }); await promise;
  assert.deepEqual(navigation, []); assert.equal(host.state[0], draft); assert.match(host.state[3], /migration missing/);
});
