// Read-only comparison of worktree JSX against the committed pre-change UI.
// @babel/parser is already present through the existing build dependencies.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { parse } from '@babel/parser';

const repo = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const git = (...args) => execFileSync('git', ['-c', `safe.directory=${repo.replaceAll('\\', '/')}`, '-C', repo, ...args], { encoding: 'utf8' });
const changed = git('diff', '--name-only', '--', 'webapp/src/pages', 'webapp/src/components').trim().split(/\r?\n/).filter(Boolean);
const allowed = new Set(['onClick', 'onSubmit', 'onChange', 'value', 'min', 'step', 'disabled', 'key']);
function structure(source) {
  const ast = parse(source, { sourceType: 'module', plugins: ['typescript', 'jsx'] });
  const records = [];
  function walk(node, childExpression = false) {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'JSXAttribute') return;
    // Local calculations inside a map callback are logic, not rendered labels.
    if (node.type === 'VariableDeclaration') childExpression = false;
    if (node.type === 'JSXOpeningElement' || node.type === 'JSXSelfClosingElement') {
      const attributes = node.attributes.filter(a => a.type !== 'JSXAttribute' || !allowed.has(a.name.name))
        .map(a => source.slice(a.start, a.end).replaceAll('\r\n', '\n'));
      records.push({ type: node.type, tag: source.slice(node.name.start, node.name.end), attributes });
    }
    if (node.type === 'JSXClosingElement') records.push({ type: node.type, tag: source.slice(node.name.start, node.name.end) });
    if (node.type === 'JSXText' && node.value.trim()) records.push({ text: node.value.replace(/\s+/g, ' ').trim() });
    if (childExpression && (node.type === 'StringLiteral' || node.type === 'NumericLiteral')) records.push({ literal: node.value });
    for (const [key, value] of Object.entries(node)) {
      if (['loc', 'start', 'end', 'extra', 'comments', 'leadingComments', 'trailingComments', 'innerComments', 'attributes'].includes(key)) continue;
      let inside = childExpression || node.type === 'JSXExpressionContainer';
      // Permission predicates are logic, not visible labels. Preserve literal
      // labels in conditional branches and logical fallbacks.
      if (node.type === 'BinaryExpression' || (node.type === 'LogicalExpression' && key === 'left') ||
          (node.type === 'ConditionalExpression' && key === 'test') ||
          (node.type === 'CallExpression' && key === 'arguments')) inside = false;
      if (Array.isArray(value)) value.forEach(n => walk(n, inside));
      else if (value && typeof value === 'object') walk(value, inside);
    }
  }
  walk(ast);
  return records;
}
for (const path of changed) {
  const original = git('show', `HEAD:${path}`);
  const current = readFileSync(resolve(repo, path), 'utf8');
  assert.deepEqual(structure(current), structure(original), `Visual JSX changed: ${path}`);
  console.log(`Preserved hierarchy, labels, icons, fields, classes and static attributes: ${path}`);
}
for (const path of ['webapp/src/App.tsx', 'webapp/src/index.css', 'webapp/vite.config.ts']) {
  assert.equal(readFileSync(resolve(repo, path), 'utf8').replaceAll('\r\n', '\n'), git('show', `HEAD:${path}`).replaceAll('\r\n', '\n'), `${path} must remain unchanged`);
}
assert.equal(git('diff', '--name-only', '--', 'webapp/supabase/functions/send-bird-email').trim(), '', 'Bird must remain unchanged');
console.log(`UI structure preservation passed for ${changed.length} modified frontend files. Allowed attributes: ${[...allowed].join(', ')}.`);
