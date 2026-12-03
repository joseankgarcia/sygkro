import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { transform } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// Render the real inventory page with controlled store results, without network access.
const source = await readFile(new URL('../src/pages/dashboard/InventoryListPage.tsx', import.meta.url), 'utf8');
const isolatedSource = source
  .replace(
    "import { useInventoryStore } from '@/lib/store/inventoryStore';",
    'const useInventoryStore = () => globalThis.__inventoryTestStore;',
  )
  .replace(
    /import \{\s*DEFAULT_INVENTORY_REASON_BY_MOVEMENT,[\s\S]*?\} from '@\/types\/inventory';/,
    `const DEFAULT_INVENTORY_REASON_BY_MOVEMENT = { stock_in: 'receiving' };
const INVENTORY_REASON_CODES_BY_MOVEMENT = {};
const INVENTORY_REASON_LABELS = {};`,
  );
const bundle = await transform(isolatedSource, { loader: 'tsx', format: 'cjs', jsx: 'transform' });
const helperSource = await readFile(new URL('../src/lib/supabase/inventoryPersistence.ts', import.meta.url), 'utf8');
const helperBundle = await transform(helperSource, { loader: 'ts', format: 'cjs' });
const helperModule = { exports: {} };
new Function('module', 'exports', helperBundle.code)(helperModule, helperModule.exports);
const require = createRequire(import.meta.url);
const auditSource = await readFile(new URL('../src/pages/dashboard/inventoryAuditFields.tsx', import.meta.url), 'utf8');
const auditBundle = await transform(auditSource, { loader: 'tsx', format: 'cjs', jsx: 'transform' });
const auditModule = { exports: {} };
new Function('require', 'module', 'exports', auditBundle.code)(require, auditModule, auditModule.exports);
const csvSource = await readFile(new URL('../src/lib/validation/csv.ts', import.meta.url), 'utf8');
const csvBundle = await transform(csvSource, { loader: 'ts', format: 'cjs' });
const csvModule = { exports: {} };
new Function('module', 'exports', csvBundle.code)(csvModule, csvModule.exports);
const module = { exports: {} };
new Function('require', 'module', 'exports', bundle.code)((name) => {
  if (name === '@/lib/supabase/inventoryPersistence') return helperModule.exports;
  if (name === '@/lib/validation/csv') return csvModule.exports;
  if (name === './inventoryAuditFields') return auditModule.exports;
  return require(name);
}, module, module.exports);
const { InventoryListPage } = module.exports;

const product = {
  id: 'test-product', name: 'Disposable Cups', sku: 'PG-000001',
  quantity: 24.5, unit: 'CASE', status: 'active', cost: 0,
  reorder_level: 0, location_id: 'test-location',
  location: { id: 'test-location', name: 'Main Store', code: 'MAIN' },
};

function render(overrides = {}) {
  globalThis.__inventoryTestStore = {
    products: [], categories: [], suppliers: [], locations: [],
    hasPermission: () => false, currentUser: { role: 'viewer' }, isLoaded: true, inventoryError: null,
    ...overrides,
  };
  return renderToStaticMarkup(React.createElement(InventoryListPage, { onNavigate() {} }));
}

test('shows active inventory name, location, decimal quantity and UOM with default filters', () => {
  // The joined view location must render even if the separate location read is empty.
  const html = render({ products: [product] });
  for (const value of ['Disposable Cups', 'Main Store', '24.5', 'CASE']) assert.ok(html.includes(value), value);
  assert.ok(!html.includes('No inventory products match criteria'));
  assert.ok(!html.includes('Add Product'), 'viewer role controls remain in place');
});

test('shows loading instead of an empty state', () => {
  const html = render({ isLoaded: false });
  assert.ok(html.includes('Loading inventory...'));
  assert.ok(!html.includes('No inventory is visible'));
});
test('server can change stock but cannot create/import products or archive inventory', () => {
  const permissions = ['inventory.read', 'inventory.receive', 'inventory.issue', 'inventory.count', 'inventory.transfer'];
  const html = render({ products: [{ ...product, uom_id: 1 }], currentUser: { role: 'server' },
    hasPermission: code => permissions.includes(code) });
  assert.ok(html.includes('Stock In / Out / Adjust'));
  assert.ok(!html.includes('Add Product'));
  assert.ok(!html.includes('Import CSV'));
  assert.ok(!html.includes('Archive Selected'));
});

test('database guest role retains read-only inventory controls', () => {
  const html = render({ products: [product], currentUser: { role: 'guest' } });
  assert.ok(html.includes('Disposable Cups'));
  assert.ok(!html.includes('Add Product'));
  assert.ok(!html.includes('Import CSV'));
  assert.ok(!html.includes('Edit Product'));
});

test('shows a query error and retry instead of an empty state', () => {
  const html = render({ inventoryError: 'Unable to load inventory (42501): permission denied' });
  assert.ok(html.includes('role="alert"'));
  assert.ok(html.includes('42501'));
  assert.ok(html.includes('Retry'));
  assert.ok(!html.includes('No inventory is visible'));
});

test('distinguishes zero visible rows from rows excluded by filters', () => {
  assert.ok(render().includes('No inventory is visible to your account'));
  const html = render({ products: [{ ...product, status: 'archived' }] });
  assert.ok(html.includes('No inventory products match criteria'));
  assert.ok(!html.includes('Disposable Cups'));
});

test('ledger renders the historical item, location, initials and typed references', async () => {
  const source = await readFile(new URL('../src/pages/dashboard/StockMovementsPage.tsx', import.meta.url), 'utf8');
  const bundle = await transform(source, { loader: 'tsx', format: 'cjs', jsx: 'transform' });
  const ledger = { exports: {} };
  const base = { product_id: 'internal-id', location_id: 'south', uom_id: 2,
    product_name: 'Historical cups', product_sku: 'CUP-01', performer_name: 'Jane Lee',
    quantity: 2, quantity_before: 5, quantity_after: 3, created_at: '2026-11-23T16:00:00Z' };
  const store = { products: [], locations: [{ id: 'south', name: 'South Shelf', code: 'S' }], movements: [
    { ...base, id: 'count', movement_type: 'adjustment', reason: 'Shelf recount', initials: 'JL',
      reference_type: 'adjustment', reference: 'Count sheet' },
    { ...base, id: 'receipt', movement_type: 'stock_in', reason: '', reference_type: 'purchase_order', reference: 'PO-12' },
  ] };
  const modules = { '@/lib/supabase/inventoryPersistence': helperModule.exports,
    '@/lib/store/inventoryStore': { useInventoryStore: () => store }, './inventoryAuditFields': auditModule.exports,
    '@/types/inventory': { INVENTORY_REASON_LABELS: {} } };
  new Function('require', 'module', 'exports', bundle.code)(name => modules[name] ?? require(name), ledger, ledger.exports);
  const html = renderToStaticMarkup(React.createElement(ledger.exports.StockMovementsPage, { onNavigate() {} }));
  for (const value of ['Historical cups', 'CUP-01', 'South Shelf', 'Jane Lee', 'Initials', 'JL',
    'Shelf recount', 'Adjustment reference', 'Count sheet', 'PO (Purchase Order)', 'PO-12', 'overflow-x-auto']) {
    assert.ok(html.includes(value), value);
  }
  assert.ok(!html.includes('internal-id'));
});
