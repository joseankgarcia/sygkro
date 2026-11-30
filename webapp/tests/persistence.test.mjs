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
  const f = fixture(); const result = await f.writer.saveProduct(product);
  assert.equal(result.success, true);
  assert.deepEqual(f.calls, [{
    rpc: 'save_product_with_inventory',
    args: {
      p_product: { ...product, initial_stock_reference: null, inventory_change_reason: null },
      p_product_id: null,
      p_original_position: null,
    },
  }]);
  assert.deepEqual(result.position, { product_id: 'p', location_id: 'south', uom_id: 2 });
  assert.equal(f.reads(), 1);
});
test('opening-stock reference and reason are trimmed into the transactional product write', async () => {
  const f = fixture();
  await f.writer.saveProduct({
    ...product,
    quantity: 3,
    initial_stock_reference: ' PO-1042 ',
    inventory_change_reason: ' New delivery ',
  });
  assert.equal(f.calls[0].args.p_product.initial_stock_reference, 'PO-1042');
  assert.equal(f.calls[0].args.p_product.inventory_change_reason, 'New delivery');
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
test('manual movements send structured audit metadata to the transactional RPC', async () => {
  for (const [movement_type, reason_code] of [['stock_in', 'receiving'], ['return', 'return'], ['stock_out', 'issue'], ['damaged', 'damage']]) {
    const f = fixture();
    await f.writer.movement({
      product_id: 'p', location_id: 'south', uom_id: 2, movement_type, quantity: 1.125,
      reason: ' count ', reason_code, reference: ' ref ', inventory_date: '2026-11-30',
    });
    assert.deepEqual(f.calls[0], {
      rpc: 'record_inventory_movement',
      args: {
        p_product_id: 'p', p_location_id: 'south', p_uom_id: 2, p_movement_type: movement_type,
        p_quantity: 1.125, p_reason_code: reason_code, p_reference: 'ref', p_notes: 'count',
        p_counted_by_name: null, p_reverses_event_id: null, p_inventory_date: '2026-11-30',
      },
    });
    assert.equal(f.reads(), 1);
  }
});
test('audited count writes preserve zero and decimal quantities plus counted-by metadata', async () => {
  for (const quantity of [0, 12.375]) {
    const f = fixture();
    await f.writer.movement({
      product_id: 'p', location_id: 'south', uom_id: 2, movement_type: 'adjustment',
      quantity, reason: 'Count', reason_code: 'physical_count', counted_by_name: 'Taylor',
    });
    assert.deepEqual(f.calls[0], {
      rpc: 'record_inventory_movement',
      args: {
        p_product_id: 'p', p_location_id: 'south', p_uom_id: 2, p_movement_type: 'adjustment',
        p_quantity: quantity, p_reason_code: 'physical_count', p_reference: null, p_notes: 'Count',
        p_counted_by_name: 'Taylor', p_reverses_event_id: null, p_inventory_date: null,
      },
    });
  }
});
test('corrections require an original event link and remain count-based', async () => {
  const f = fixture();
  await f.writer.movement({
    product_id: 'p', location_id: 'south', uom_id: 2, movement_type: 'adjustment',
    quantity: 8, reason: 'Correcting a miscount', reason_code: 'correction', reverses_event_id: 'event-1',
  });
  assert.equal(f.calls[0].rpc, 'record_inventory_movement');
  assert.equal(f.calls[0].args.p_reverses_event_id, 'event-1');
  assert.equal(f.calls[0].args.p_reason_code, 'correction');
  assert.throws(() => f.writer.movement({
    product_id: 'p', location_id: 'south', uom_id: 2, movement_type: 'adjustment',
    quantity: 8, reason: 'Correction missing link', reason_code: 'correction',
  }), /physical counts linked/);
  assert.throws(() => f.writer.movement({
    product_id: 'p', location_id: 'south', uom_id: 2, movement_type: 'stock_in',
    quantity: 1, reason: 'Invalid correction', reason_code: 'correction', reverses_event_id: 'event-1',
  }), /physical counts linked/);
});
test('transfer RPC preserves source, destination and UOM and never emits an unpaired direct transfer', async () => {
  const f = fixture(); await f.writer.transfer({ product_id: 'p', uom_id: 2, source_location_id: 'south', destination_location_id: 'north', quantity: 0.125, reason: 'Moving to a new storage area' });
  assert.deepEqual(f.calls, [{ rpc: 'transfer_inventory', args: { p_product_id: 'p', p_uom_id: 2, p_from_location_id: 'south', p_to_location_id: 'north', p_quantity: 0.125, p_notes: 'Moving to a new storage area' } }]);
  assert.throws(() => f.writer.transfer({ product_id: 'p', uom_id: 2, source_location_id: 'south', destination_location_id: 'north', quantity: 0.125, reason: ' ' }), /reason of 1 to 500 characters/);
  assert.throws(() => f.writer.movement({ movement_type: 'transfer', quantity: 1 }), /transfer operation/);
});
test('RLS/database failures and transport failures do not report success or refetch', async () => {
  for (const settings of [{ error: { code: '42501', message: 'Denied' } }, { reject: new Error('Network unavailable') }]) {
    const f = fixture(settings); const result = await f.writer.archive('p');
    assert.equal(result.success, false); assert.ok(result.error); assert.equal(f.reads(), 0);
  }
});
test('missing RPC/schema errors identify the unapplied migration instead of using memory fallback', () => {
  assert.match(databaseMessage({ code: 'PGRST202', message: 'Function not found' }), /20261130115500_inventory_ledger_signature_reference\.sql/);
  assert.match(databaseMessage({ code: 'PGRST204', message: 'Column not found' }), /schema cache/);
});
test('a committed write with a failed read warns explicitly and is never repeated', async () => {
  let writes = 0;
  const result = await saveAndRefresh(async () => { writes++; return { data: { product_id: 'p', location_id: 'south', uom_id: 2 }, error: null }; }, async () => { throw new Error('Read denied'); });
  assert.equal(result.success, true); assert.match(result.warning, /Saved to Supabase, but refreshing failed.*Read denied/); assert.equal(writes, 1);
});
