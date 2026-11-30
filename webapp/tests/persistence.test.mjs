import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { transform } from 'esbuild';

const source = await readFile(new URL('../src/lib/supabase/inventoryPersistence.ts', import.meta.url), 'utf8');
const compiled = await transform(source, { loader: 'ts', format: 'cjs' });
const module = { exports: {} };
new Function('module', 'exports', compiled.code)(module, module.exports);
const { inventoryWriter, positionKey, resolveProduct, validateQuantity, saveAndRefresh, databaseMessage } = module.exports;

function fixture({ error = null, refreshError = null, reject = null } = {}) {
  const calls = []; let reads = 0;
  const response = { data: { product_id: 'p', location_id: 'south', uom_id: 2 }, error };
  const client = {
    from(table) {
      const call = { table }; calls.push(call);
      const query = {
        insert(value) { call.insert = value; return query; },
        update(value) { call.update = value; return query; },
        eq(column, value) { call.where = [column, value]; return query; },
        select(value) { call.select = value; return query; },
        single() { return reject ? Promise.reject(reject) : Promise.resolve(response); },
      }; return query;
    },
    rpc(name, args) { calls.push({ rpc: name, args }); return reject ? Promise.reject(reject) : Promise.resolve(response); },
  };
  const writer = inventoryWriter(client, async () => { reads++; if (refreshError) throw refreshError; });
  return { writer, calls, reads: () => reads };
}
const product = { name: 'Cups', sku: 'CUP', barcode: '123', description: 'Paper', category_id: 'cat', supplier_id: 'supplier',
  unit: 'Each', location_id: 'south', quantity: 0, cost: 1.25, selling_price: 2.5,
  status: 'active', image_url: 'https://example.com/cups.png', notes: 'Keep dry', reorder_level: 10, reorder_quantity: 20 };

test('position identifiers distinguish location/UOM and reject ambiguous product-only keys', () => {
  const positions = [{ id: 'p', location_id: 'north', uom_id: 1 }, { id: 'p', location_id: 'south', uom_id: 1 }, { id: 'p', location_id: 'south', uom_id: 2 }];
  assert.equal(resolveProduct(positions, 'p'), undefined);
  for (const p of positions) assert.equal(resolveProduct(positions, positionKey(p)), p);
  assert.equal(resolveProduct([positions[0]], 'p'), positions[0]);
});
test('zero counts and three-decimal quantities validate without truncation', () => {
  for (const q of [0, 0.001, 24.5, 999999998.123, 999999999.999]) assert.equal(validateQuantity(q, true), q);
  for (const q of [-1, NaN, Infinity, 0.0001, 1000000000]) assert.throws(() => validateQuantity(q, true));
  assert.throws(() => validateQuantity(0));
});
test('the entire existing product form goes to one transactional RPC without discarded values', async () => {
  const f = fixture(); const result = await f.writer.saveProduct(product, undefined, { initials: 'JL', requestId: 'request' });
  assert.equal(result.success, true);
  assert.deepEqual(f.calls, [{ rpc: 'save_product_with_inventory', args: { p_product: product, p_product_id: null, p_original_position: null, p_initials: 'JL', p_reason: null, p_request_id: 'request' } }]);
  assert.deepEqual(result.position, { product_id: 'p', location_id: 'south', uom_id: 2 });
  assert.equal(f.reads(), 1);
});
test('edits carry the original position and expected quantity for atomic count/transfer checks', async () => {
  const f = fixture();
  await f.writer.saveProduct({ ...product, location_id: 'north', quantity: 2.125, status: 'discontinued' }, { ...product, id: 'p', uom_id: 2, quantity: 4.5 });
  assert.deepEqual(f.calls[0].args.p_original_position, { location_id: 'south', uom_id: 2, quantity: 4.5 });
  assert.equal(f.calls[0].args.p_product.status, 'discontinued');
  assert.equal(f.calls[0].args.p_product_id, 'p');
});
test('archive and deletion replacement update is_active without removing history', async () => {
  const f = fixture(); await f.writer.archive('p');
  assert.deepEqual(f.calls[0], { table: 'products', update: { is_active: false, lifecycle_status: 'archived' }, where: ['product_id', 'p'], select: 'product_id' });
});
test('locations persist address/name/code and use safe soft deactivation', async () => {
  const f = fixture();
  await f.writer.addLocation({ name: ' Shelf ', code: ' sh1 ', address: 'Dock 2' });
  await f.writer.updateLocation('shelf', { name: 'New shelf', address: '' });
  await f.writer.deactivateLocation('shelf');
  assert.deepEqual(f.calls[0].insert, { location_name: 'Shelf', location_code: 'SH1', address: 'Dock 2', location_type: 'storage' });
  assert.deepEqual(f.calls[1].update, { location_name: 'New shelf', address: null });
  assert.deepEqual(f.calls[2].update, { is_active: false }); assert.equal(f.reads(), 3);
});
test('category creation supplies the required unique code and deletion preserves references', async () => {
  const f = fixture(); await f.writer.addCategory({ name: ' Paper ', description: ' Dry ' });
  await f.writer.updateCategory('cat', { name: 'New name', description: '' }); await f.writer.deactivateCategory('cat');
  assert.match(f.calls[0].insert.category_code, /^CAT-[a-f0-9-]{36}$/);
  assert.equal(f.calls[0].insert.category_name, 'Paper'); assert.equal(f.calls[0].insert.description, 'Dry');
  assert.deepEqual(f.calls[1].update, { category_name: 'New name', description: null });
  assert.deepEqual(f.calls[2].update, { is_active: false }); assert.equal(f.reads(), 3);
});
test('audited receipts/issues preserve the requested position and distinguish PO references', async () => {
  for (const movement_type of ['stock_in', 'return', 'stock_out', 'damaged', 'lost']) {
    const f = fixture();
    const reference_type = movement_type === 'stock_in' ? 'purchase_order' : 'other';
    await f.writer.movement({ product_id: 'p', location_id: 'south', uom_id: 2, movement_type,
      quantity: 1.125, reason: ' count ', reference: ' ref ', reference_type, request_id: 'request' });
    assert.deepEqual(f.calls[0], { rpc: 'record_inventory_movement', args: {
      p_product_id: 'p', p_location_id: 'south', p_uom_id: 2, p_movement_type: movement_type, p_quantity: 1.125,
      p_reason: 'count', p_reference: 'ref', p_reference_type: reference_type, p_initials: null, p_request_id: 'request',
    } });
    assert.equal(f.reads(), 1);
  }
});
test('manual counts require a meaningful reason and initials, including for zero counts', async () => {
  const f = fixture();
  const count = { product_id: 'p', location_id: 'south', uom_id: 2, movement_type: 'adjustment',
    quantity: 0, reference: ' Count sheet ', request_id: 'request' };
  assert.throws(() => f.writer.movement({ ...count, reason: ' \t\n', initials: 'JL' }), /reason/);
  assert.throws(() => f.writer.movement({ ...count, reason: 'Physical count' }), /initials/);
  assert.throws(() => f.writer.movement({ ...count, movement_type: 'stock_out', quantity: 1,
    reason: 'Dispatch', reference_type: 'purchase_order' }), /purchase order/);
  assert.deepEqual(f.calls, []);
  await f.writer.movement({ ...count, reason: ' Physical count ', initials: ' JL ' });
  assert.deepEqual(f.calls[0].args, {
    p_product_id: 'p', p_location_id: 'south', p_uom_id: 2, p_movement_type: 'adjustment', p_quantity: 0,
    p_reason: 'Physical count', p_reference: 'Count sheet', p_reference_type: null, p_initials: 'JL', p_request_id: 'request',
  });
});
test('transfer RPC preserves source, destination and UOM and never emits an unpaired direct transfer', async () => {
  const f = fixture(); await f.writer.transfer({ product_id: 'p', uom_id: 2, source_location_id: 'south', destination_location_id: 'north', quantity: 0.125, request_id: 'request' });
  assert.deepEqual(f.calls, [{ rpc: 'transfer_inventory', args: { p_product_id: 'p', p_uom_id: 2, p_from_location_id: 'south', p_to_location_id: 'north', p_quantity: 0.125, p_notes: null, p_request_id: 'request' } }]);
  assert.throws(() => f.writer.movement({ movement_type: 'transfer', quantity: 1 }), /transfer operation/);
});
test('RLS/database failures and transport failures do not report success or refetch', async () => {
  for (const settings of [{ error: { code: '42501', message: 'Denied' } }, { reject: new Error('Network unavailable') }]) {
    const f = fixture(settings); const result = await f.writer.archive('p');
    assert.equal(result.success, false); assert.ok(result.error); assert.equal(f.reads(), 0);
  }
});
test('missing RPC/schema errors identify the unapplied migration instead of using memory fallback', () => {
  assert.match(databaseMessage({ code: 'PGRST202', message: 'Function not found' }), /Apply the Phase 1 and WBS 3.6 migrations/);
  assert.match(databaseMessage({ code: 'PGRST204', message: 'Column not found' }), /schema cache/);
});
test('a committed write with a failed read warns explicitly and is never repeated', async () => {
  let writes = 0;
  const result = await saveAndRefresh(async () => { writes++; return { data: { product_id: 'p', location_id: 'south', uom_id: 2 }, error: null }; }, async () => { throw new Error('Read denied'); });
  assert.equal(result.success, true); assert.match(result.warning, /Saved to Supabase, but refreshing failed.*Read denied/); assert.equal(writes, 1);
});
