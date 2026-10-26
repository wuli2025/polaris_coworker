const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const ts = require('typescript');
const vue = require('vue');
const storage = new Map(), channels = [];
const deferred = () => { let resolve; const promise = new Promise(r => resolve = r); return { promise, resolve }; };
global.localStorage = { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k) };
const net = { setConnection: (base, token) => channels.push({ base, token }), getBase: () => '', setOnUnauthorized() {}, NetError: Error, parseJson: async res => { const data = await res.json(); if (!res.ok) throw new Error(data.error); return data; } };
const mocks = {
  vue,
  './account': { account: vue.ref({ nodeId: 'fixture-phone' }), freshAssertion: async () => 'fixture-assertion', deviceName: () => '手机' },
  './tunnel': { tunnelAvailable: async () => true, stopTunnel: async () => {}, startTunnel: async () => 'http://fixture-host.test', tunnelState: async () => ({ state: 'connected' }) },
  './net': net,
};
const file = path.join(__dirname, '../core/connect.ts'), mod = { exports: {} };
const source = fs.readFileSync(file, 'utf8').replace(/import\.meta\.env/g, '({})');
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
vm.runInThisContext(`(function(require,module,exports){${code}\n})`, { filename: file })(name => mocks[name], mod, mod.exports);
const connect = mod.exports;
async function tick() { for (let i = 0; i < 20; i++) await Promise.resolve(); }
async function run() {
  const health = deferred(); global.fetch = () => health.promise;
  const first = connect.connectTo({ nodeId: 'a', name: '电脑 A' }); await tick();
  await connect.disconnect(true); health.resolve(new Response('{}', { status: 200 }));
  assert.equal(await first, false); assert.equal(connect.phase.value, 'idle');
  assert.equal(channels.filter(c => c.base).length, 0);
  console.log('PASS cancelling a pending tunnel health request cannot restore auth/ready state');
  for (const allowed of [true, false]) {
    const login = deferred();
    global.fetch = url => url.endsWith('/api/health') ? Promise.resolve(new Response('{}')) : login.promise;
    const pending = connect.connectTo({ nodeId: 'b', name: '电脑 B' }); await tick();
    await connect.disconnect(true);
    login.resolve(new Response(JSON.stringify(allowed ? { token: 'fixture-token', user: { username: 'fixture', role: 'member' } } : { error: 'approval_pending:请确认手机' }), { status: allowed ? 200 : 403 }));
    assert.equal(await pending, false); assert.equal(connect.phase.value, 'idle');
    assert.equal(storage.get('polaris.v2.sessions'), '{}');
  }
  assert.equal(channels.filter(c => c.base).length, 0);
  console.log('PASS late approval success/pending responses cannot save a session after cancellation');
}
run().catch(e => { console.error(e); process.exitCode = 1; });
