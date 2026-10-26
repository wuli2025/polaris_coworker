import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const root = resolve(import.meta.dirname, '..');
const generator = join(root, 'scripts', 'generate-figma-demo-pack.mjs');
const output = mkdtempSync(join(tmpdir(), 'polaris-figma-demos-'));

const expected = [
  'fe-01-ready-for-dev.html',
  'fe-02-layout-inspect.html',
  'fe-03-component-map.html',
  'fe-04-token-alias.html',
  'fe-05-asset-export.html',
  'fe-06-behavior-inspect.html',
  'fe-07-annotations.html',
  'fe-08-mcp-context.html',
  'ix-01-user-flow.html',
  'ix-02-state-inventory.html',
  'ix-03-interaction-rule.html',
  'ix-04-overlay-scroll.html',
  'ix-05-interactive-component.html',
  'ix-06-variables-logic.html',
  'ix-07-share-test.html',
  'ix-08-motion-inspect.html',
];

try {
  assert.equal(existsSync(generator), true, 'generator should exist');
  const run = spawnSync(process.execPath, [generator, output], { encoding: 'utf8' });
  assert.equal(run.status, 0, `generator failed:\n${run.stderr || run.stdout}`);

  const files = readdirSync(output).sort();
  assert.deepEqual(files, ['index.html', ...expected].sort(), 'pack should contain one index and 16 demos');

  const index = readFileSync(join(output, 'index.html'), 'utf8');
  assert.match(index, /16 个可操作案例/);
  for (const file of expected) {
    assert.match(index, new RegExp(`href="${file}"`), `index should link ${file}`);
  }

  for (const file of expected) {
    const html = readFileSync(join(output, file), 'utf8');
    assert.match(html, /^<!doctype html>/i, `${file} should be HTML5`);
    assert.match(html, /data-demo-id="(?:fe|ix)-\d{2}"/, `${file} should expose its demo id`);
    assert.match(html, /id="demo-status"[^>]*aria-live="polite"/, `${file} should expose live status`);
    assert.match(html, /data-action=/, `${file} should contain a real action`);
    assert.match(html, /href="index.html"/, `${file} should link back to the index`);
    assert.doesNotMatch(html, /\ssrc\s*=\s*["']https?:/i, `${file} should not load external assets`);
    assert.doesNotMatch(html, /<link\b[^>]*href=/i, `${file} should inline its CSS`);
  }

  console.log(`PASS generated ${expected.length} standalone demos plus index`);
} finally {
  rmSync(output, { recursive: true, force: true });
}
