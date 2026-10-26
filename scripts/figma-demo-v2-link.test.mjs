import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const path = '/mnt/c/Users/mi/Desktop/Polaris-Figma产品方案-V2.html';
const html = readFileSync(path, 'utf8');

assert.match(
  html,
  /href="Polaris-Figma案例包\/index\.html"/,
  'V2 report should link to the openable demo pack',
);
assert.match(html, />打开 16 个案例/);
console.log('PASS V2 report links to the demo pack');
