import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { transform } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const require = createRequire(import.meta.url);
const source = await readFile(new URL('../src/pages/dashboard/DashboardOverviewPage.tsx', import.meta.url), 'utf8');
const bundle = await transform(source, { loader: 'tsx', format: 'cjs', jsx: 'transform' });
const module = { exports: {} };
new Function('require', 'module', 'exports', bundle.code)((name) => {
  if (name === '@/lib/store/inventoryStore') {
    return { useInventoryStore: () => globalThis.__dashboardTestStore };
  }
  if (name === '@/lib/supabase/inventoryPersistence') {
    return { positionKey: (product) => product.id };
  }
  if (name === './inventoryAuditFields') {
    return { inventoryMovementLabel: () => '' };
  }
  if (name === 'lucide-react') {
    return new Proxy({}, { get: () => () => null });
  }
  return require(name);
}, module, module.exports);
const { DashboardOverviewPage } = module.exports;

function render(role, overrides = {}) {
  globalThis.__dashboardTestStore = {
    products: [], categories: [], suppliers: [], locations: [], movements: [],
    organization: { name: 'Test Organization' },
    currentUser: { role },
    ...overrides,
  };
  return renderToStaticMarkup(React.createElement(DashboardOverviewPage, { onNavigate() {} }));
}

test('admin and manager keep the existing operations dashboard', () => {
  for (const role of ['admin', 'manager']) {
    const html = render(role);
    assert.ok(html.includes('Inventory Operations Dashboard'), role);
    assert.ok(html.includes('Active Products'), role);
    assert.ok(html.includes('Attention Needed'), role);
    assert.ok(html.includes('Recent Stock Activity Ledger'), role);
  }
});

test('server dashboard includes inventory actions, attention items, and recent activity', () => {
  const product = {
    id: 'product-1', sku: 'SKU-1', name: 'Low Stock Item', status: 'active',
    quantity: 1, reorder_level: 2, reorder_quantity: 5, unit: 'cases',
    cost: 1, selling_price: 2, location_id: 'location-1', uom_id: 1,
  };
  const movement = {
    id: 'movement-1', product_id: product.id, location_id: product.location_id,
    uom_id: product.uom_id, quantity_delta: -1, quantity_before: 2,
    quantity_after: 1, reason: 'Used', movement_type: 'stock_out',
    product_sku: product.sku, product_name: product.name,
  };
  const html = render('server', { products: [product], movements: [movement] });
  assert.ok(html.includes('Update Inventory'));
  assert.ok(html.includes('View Current Inventory'));
  assert.ok(html.includes('Attention Needed'));
  assert.ok(html.includes('Low Stock Item'));
  assert.ok(html.includes('Recent Stock Activity Ledger'));
  assert.ok(html.includes('SKU-1'));
  assert.ok(!html.includes('Inventory Value by Category'));
  assert.ok(!html.includes('Inventory Operations Dashboard'));
  assert.ok(!html.includes('Active Products'));
});

test('guest dashboard directs to current inventory only', () => {
  const html = render('guest');
  assert.ok(html.includes('View Current Inventory'));
  assert.ok(!html.includes('Update Inventory'));
  assert.ok(!html.includes('Inventory Operations Dashboard'));
  assert.ok(!html.includes('Attention Needed'));
  assert.ok(!html.includes('Recent Stock Activity Ledger'));
  assert.equal((html.match(/<button/g) ?? []).length, 1);
});
