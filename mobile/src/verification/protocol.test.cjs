/* Run: node src/verification/protocol.test.cjs. No server or native bridge required. */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const ts = require('typescript');
const vue = require('vue');
const root = path.resolve(__dirname, '..');
const wait = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const storage = new Map();
global.localStorage = { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: k => storage.delete(k) };
const active = vue.ref({ nodeId: 'computer-a', name: '电脑 A' }), connected = vue.ref(true);
const calls = [], listeners = new Set(), statuses = new Set();
let handler = async cmd => {
  if (cmd === 'conv_list_projects') return [{ id: 'project-a', name: '项目 A' }];
  if (cmd === 'conv_list_conversations' || cmd === 'conv_get_messages') return [];
  if (cmd === 'conv_create_conversation') return { id: 'server-conversation' };
  if (cmd === 'chat_send') return 'request-1';
};
const net = { invoke: async (cmd, args) => { calls.push({ cmd, args }); return handler(cmd, args); }, listen: (_topic, cb) => { listeners.add(cb); return () => listeners.delete(cb); }, onWsStatus: cb => { statuses.add(cb); return () => statuses.delete(cb); } };
const mocks = { 'core/net': net, 'core/connect': { active, connected }, 'core/account': { account: vue.ref({ uid: 'account-a' }) } };
const modules = new Map();
function load(relative) {
  const id = relative.replace(/\\/g, '/').replace(/\.ts$/, '');
  if (mocks[id]) return mocks[id];
  if (modules.has(id)) return modules.get(id).exports;
  const file = path.join(root, `${id}.ts`), mod = { exports: {} }; modules.set(id, mod);
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const localRequire = name => name.startsWith('.') ? load(path.posix.normalize(path.posix.join(path.posix.dirname(id), name))) : require(name);
  vm.runInThisContext(`(function(require,module,exports){${code}\n})`, { filename: file })(localRequire, mod, mod.exports);
  return mod.exports;
}
const chat = load('features/chat');
const emit = payload => { for (const cb of listeners) cb(payload); };
const online = value => { for (const cb of statuses) cb(value); };
async function run() {
  chat.attachChat('computer-a'); online(true); await wait();
  chat.newConversation({ id: 'project-a', name: '项目 A' });
  const first = chat.currentSession.value; first.draft = '生成报告'; first.attachments = ['/tmp/reference.txt'];
  await chat.sendMessage(first, { providerId: 'model-a', skillIds: ['skill-a'], workMode: 'work' });
  const send = calls.find(c => c.cmd === 'chat_send');
  assert.deepEqual(send.args, { args: { prompt: '生成报告', conversationId: 'server-conversation', permissionMode: 'auto_current', providerId: 'model-a', skillIds: ['skill-a'], workMode: 'work' } });
  assert.deepEqual(calls.find(c => c.cmd === 'chat_attach_files').args, { conversationId: 'server-conversation', paths: ['/tmp/reference.txt'] });
  assert.ok(calls.findIndex(c => c.cmd === 'chat_attach_files') < calls.findIndex(c => c.cmd === 'chat_send'));
  console.log('PASS original nested chat_send args, project binding, attach-before-send');

  emit({ kind: 'delta', conversationId: first.id, text: '第一段' });
  chat.newConversation();
  const second = chat.currentSession.value;
  emit({ kind: 'delta', conversationId: first.id, text: '继续输出' });
  emit({ kind: 'tool', conversationId: first.id, tool: 'write_file' });
  emit({ kind: 'artifact', conversationId: first.id, text: '/report.md' });
  emit({ kind: 'artifact', conversationId: first.id, text: '/report.md' });
  assert.equal(calls.filter(c => c.cmd === 'chat_cancel').length, 0);
  assert.equal(second.messages.length, 0);
  assert.equal(first.messages.find(m => m.role === 'assistant').text, '第一段继续输出');
  assert.deepEqual(first.messages.find(m => m.role === 'assistant').artifacts, ['/report.md']);
  console.log('PASS navigation keeps runs alive; interleaved events stay in their conversation');

  const pending = deferred(), previousHandler = handler;
  handler = (cmd, args) => cmd === 'chat_send' ? pending.promise : previousHandler(cmd, args);
  second.draft = '一个可停止的任务'; const sending = chat.sendMessage(second, {}); await wait();
  await chat.stopRun(second); assert.equal(second.state, 'stopping');
  pending.resolve('request-pending'); await sending;
  assert.deepEqual(calls.find(c => c.cmd === 'chat_cancel').args, { reqId: 'request-pending' });
  assert.equal(second.state, 'stopped');
  console.log('PASS stop before request ID arrives waits and cancels exactly once');

  handler = previousHandler;
  chat.newConversation(); const third = chat.currentSession.value; third.draft = '另一个任务';
  await chat.sendMessage(third, {});
  handler = (cmd, args) => cmd === 'chat_cancel' ? Promise.reject(new Error('电脑拒绝停止')) : previousHandler(cmd, args);
  await chat.stopRun(third);
  assert.equal(third.state, 'running'); assert.equal(third.error, '电脑拒绝停止');
  online(false); assert.equal(third.state, 'unknown');
  third.draft = '不能自动重发'; assert.equal(await chat.sendMessage(third, {}), false);
  console.log('PASS cancel failures retain running state; disconnect never reports completion or resends');

  const history = deferred(); handler = (cmd, args) => cmd === 'conv_get_messages' ? history.promise : previousHandler(cmd, args);
  online(true); chat.newConversation(); const fourth = chat.currentSession.value;
  const loading = chat.loadMessages(fourth);
  emit({ kind: 'delta', conversationId: fourth.id, text: '新事件' });
  history.resolve([{ role: 'assistant', content: '旧快照', created_at: Date.now() }]); await loading; await wait(60);
  assert.equal(fourth.messages[0].text, '新事件');
  console.log('PASS stale history snapshot cannot overwrite a newer stream delta');

  const cancellations = calls.filter(c => c.cmd === 'chat_cancel').length;
  chat.detachChat(); connected.value = false; active.value = { nodeId: 'computer-b', name: '电脑 B' };
  chat.prepareHost('computer-b');
  assert.equal(chat.hostId.value, 'computer-b'); assert.equal(chat.conversations.value.length, 0); assert.equal(chat.currentId.value, '');
  console.log('PASS selecting an offline host clears the previous host view before connection succeeds');
  connected.value = true; handler = previousHandler; chat.attachChat('computer-b'); online(true); await wait();
  chat.newConversation(); assert.equal(chat.currentSession.value.host, 'computer-b'); assert.equal(chat.currentSession.value.messages.length, 0);
  assert.equal(calls.filter(c => c.cmd === 'chat_cancel').length, cancellations);
  chat.flushChat();
  assert.ok(storage.has('polaris.m.conv.computer-a.server-conversation'));
  assert.equal(storage.has('polaris.m.conv.computer-b.server-conversation'), false);
  console.log('PASS host switch does not cancel old runs or mix cache keys');
  storage.set('polaris.m.hosts', JSON.stringify([{ id: 'old-host-id', nodeId: 'legacy-computer' }]));
  storage.set('polaris.m.convidx.old-host-id', JSON.stringify([{ id: 'old-conv', title: '旧版会话', at: 123 }]));
  storage.set('polaris.m.conv.old-host-id.old-conv', JSON.stringify([{ role: 'user', text: '旧版消息', at: 123 }]));
  const convs = load('features/convs');
  assert.equal(convs.listConvs('legacy-computer')[0].title, '旧版会话');
  assert.equal(convs.loadConv('legacy-computer', 'old-conv')[0].text, '旧版消息');
  assert.equal(convs.loadConv('other-computer', 'old-conv').length, 0);
  console.log('PASS old host cache is reused only for an exact matching NodeId');
  chat.resetChat();
}
run().catch(e => { chat.resetChat(); console.error(e); process.exitCode = 1; });
