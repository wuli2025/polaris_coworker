/* Compile every SFC and server-render the important states without a native bridge. */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const ts = require('typescript');
const { parse, compileScript, compileStyle, compileTemplate } = require('@vue/compiler-sfc');
const vue = require('vue');
const { renderToString } = require('@vue/server-renderer');
const root = path.resolve(__dirname, '..');
const files = fs.readdirSync(root, { recursive: true }).filter(f => f.endsWith('.vue'));
let count = 0;
for (const f of files) {
  const file = path.join(root, f), source = fs.readFileSync(file, 'utf8');
  const { descriptor, errors } = parse(source, { filename: file }); assert.equal(errors.length, 0, f);
  if (descriptor.scriptSetup) compileScript(descriptor, { id: `test-${count}`, inlineTemplate: true });
  else if (descriptor.template) {
    const template = compileTemplate({ source: descriptor.template.content, filename: file, id: `test-${count}` });
    assert.equal(template.errors.length, 0, f);
  }
  for (const style of descriptor.styles) {
    const output = compileStyle({ source: style.content, filename: file, id: `test-${count}`, scoped: style.scoped });
    assert.equal(output.errors.length, 0, f);
  }
  count++;
}
console.log(`PASS all ${count} Vue SFC templates and styles compile`);
global.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
global.document = { activeElement: null, addEventListener() {}, removeEventListener() {} };
const computers = vue.ref([]), computersError = vue.ref(''), computersLoading = vue.ref(false);
const account = vue.ref({ uid: 'fixture', email: 'hello@example.test', displayName: '林一' });
const active = vue.ref(null), connected = vue.ref(false), phase = vue.ref('idle'), phaseMessage = vue.ref('');
const mocks = {
  'core/account': { account, deviceName: () => '我的手机' },
  'core/connect': { active, connected, phase, phaseMessage },
  'features/computers': { computers, computersError, computersLoading, connecting: vue.ref(false), refreshComputers() {}, chooseComputer() {} },
  'features/navigation': { registerBack: () => () => {}, push() {}, back() {} },
  'features/feedback': { relativeTime: () => '5 分钟前', osLabel: (os, fb = '') => os || fb, toast() {}, errorText: e => e.message },
};
const modules = new Map();
function load(id) {
  id = id.replace(/\\/g, '/');
  const mockId = id.replace(/\.ts$/, ''); if (mocks[mockId]) return mocks[mockId];
  if (modules.has(id)) return modules.get(id).exports;
  let file = path.join(root, id); if (!path.extname(file)) file += '.ts';
  let source = fs.readFileSync(file, 'utf8');
  if (file.endsWith('.vue')) {
    const { descriptor } = parse(source, { filename: file });
    source = compileScript(descriptor, { id: id.replace(/\W/g, '_'), inlineTemplate: true, templateOptions: { ssr: true } }).content;
  }
  const mod = { exports: {} }; modules.set(id, mod);
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  const req = name => name.startsWith('.') ? load(path.posix.normalize(path.posix.join(path.posix.dirname(id), name))) : require(name);
  vm.runInThisContext(`(function(require,module,exports){${code}\n})`, { filename: file })(req, mod, mod.exports);
  return mod.exports;
}
async function render(id, props = {}) { return renderToString(vue.createSSRApp(load(id).default, props)); }
async function run() {
  const login = await render('screens/LoginScreen.vue');
  assert.ok(login.includes('邮箱地址') && login.includes('发送验证码') && login.includes('autocomplete="one-time-code"'));
  assert.ok(!/PLRK1|授权码|主机地址/.test(login));
  console.log('PASS email-only login renders with verification and autofill');
  let home = await render('screens/ComputersScreen.vue');
  assert.ok(home.includes('在电脑上安装北极星并用同一邮箱登录'));
  computers.value = [{ nodeId: 'fixture-a', name: '工作室电脑', os: 'Windows', online: true, lastSeen: Date.now() }, { nodeId: 'fixture-b', name: '家里的 Mac', os: 'macOS', online: false, lastSeen: Date.now() }];
  active.value = { nodeId: 'fixture-a', name: '工作室电脑' }; connected.value = true;
  home = await render('screens/ComputersScreen.vue');
  assert.ok(home.includes('当前连接') && home.includes('最近在线') && home.includes('2 台电脑 · 1 台在线'));
  console.log('PASS empty, online, offline, and currently connected computer cards render');
  computersError.value = '账号中心暂时不可用';
  home = await render('screens/ComputersScreen.vue'); assert.ok(home.includes('账号中心暂时不可用'));
  const approval = await render('components/task/ApprovalCard.vue', { title: '写入报告', description: '保存一份文件' });
  assert.ok(approval.includes('当前电脑暂不支持手机审批'));
  assert.ok(!approval.includes('允许一次'));
  console.log('PASS backend errors render verbatim; unavailable approvals cannot submit');
}
run().catch(e => { console.error(e); process.exitCode = 1; });
