import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { transform } from 'esbuild';

const source = await readFile(new URL('../src/lib/validation/csv.ts', import.meta.url), 'utf8');
const bundle = await transform(source, { loader: 'ts', format: 'cjs' });
const module = { exports: {} };
new Function('module', 'exports', bundle.code)(module, module.exports);
const { parseCSVRecords } = module.exports;

test('parses quoted commas, escaped quotes, and embedded newlines', () => {
  const parsed = parseCSVRecords('SKU,Product Name,Category\r\nA-1,"Coffee, dark","Beverages"\r\nA-2,"Tea ""Special""\nBlend",');
  assert.equal(parsed.error, undefined);
  assert.deepEqual(parsed.rows, [
    ['SKU', 'Product Name', 'Category'],
    ['A-1', 'Coffee, dark', 'Beverages'],
    ['A-2', 'Tea "Special"\nBlend', ''],
  ]);
});

test('rejects malformed quoted CSV', () => {
  assert.match(parseCSVRecords('SKU,Product Name\nA-1,"Unclosed').error, /unclosed quoted field/i);
  assert.match(parseCSVRecords('SKU,Product Name\nA-1,mis"placed').error, /misplaced quote/i);
});
