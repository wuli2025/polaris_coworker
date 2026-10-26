const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const ts = require('typescript');
const storage = new Map(), sockets = [], requests = [];
global.localStorage = { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k) };
global.WebSocket = class {
  static OPEN = 1; static CONNECTING = 0;
  readyState = 0;
  constructor(url) { this.url = url; sockets.push(this); }
  close() { this.readyState = 3; }
  open() { this.readyState = 1; this.onopen?.(); }
  message(payload) { this.onmessage?.({ data: JSON.stringify({ topic: 'chat:stream', payload }) }); }
};
global.fetch = async (url, init) => { requests.push({ url, init }); return new Response('{}', { status: 200 }); };
const file = path.join(__dirname, '../core/net.ts'), mod = { exports: {} };
const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
vm.runInThisContext(`(function(module,exports){${code}\n})`, { filename: file })(mod, mod.exports);
const net = mod.exports;
async function run() {
  const events = [], states = [];
  net.setConnection('http://fixture-a.test', 'fixture-session');
  const off = net.listen('chat:stream', e => events.push(e));
  net.onWsStatus(state => states.push(state));
  const old = sockets[0]; old.open(); old.message({ text: 'a' });
  net.setConnection('http://fixture-b.test', 'fixture-session');
  const next = sockets[1]; next.open();
  old.onclose(); old.onerror(); old.message({ text: 'stale' }); next.message({ text: 'b' });
  assert.deepEqual(events, [{ text: 'a' }, { text: 'b' }]);
  assert.equal(next.readyState, 1); assert.equal(states.at(-1), true);
  console.log('PASS late old-socket close/error/messages cannot disturb the new connection');
  await net.invoke('chat_cancel', { reqId: 'fixture-request' });
  assert.equal(requests.at(-1).url, 'http://fixture-b.test/api/invoke');
  assert.deepEqual(JSON.parse(requests.at(-1).init.body), { cmd: 'chat_cancel', args: { reqId: 'fixture-request' } });
  const ctl = new AbortController(); await net.fileFetch('/report.html', ctl.signal);
  assert.equal(requests.at(-1).init.signal, ctl.signal);
  assert.ok(!requests.at(-1).url.includes('token='));
  assert.ok(net.fileUrl('/video.mp4').includes('token='));
  console.log('PASS invoke envelope, header-auth preview, optional abort, and media URL remain compatible');
  off(); net.setConnection('', '');
}
run().catch(e => { console.error(e); process.exitCode = 1; });
