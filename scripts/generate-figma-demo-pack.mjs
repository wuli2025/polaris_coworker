import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';

const outputDir = resolve(process.argv[2] || '/mnt/c/Users/mi/Desktop/Polaris-Figma案例包');
mkdirSync(outputDir, { recursive: true });

const demos = [
  {
    id: 'fe-01', file: 'fe-01-ready-for-dev.html', role: '前端工程师',
    title: '找到真正可以开发的版本', label: 'Ready for Dev',
    intro: '体验如何从探索稿、旧版本和待确认稿中，快速锁定最新的可开发画面。',
    goal: '避免前端实现旧稿、错误分支或尚未确认的探索方案。',
    steps: ['观察三个设计版本', '选择带 Ready 标记的最新版本', '读取版本与变更摘要'],
    learn: ['页面状态必须显式保存', '版本号和变更摘要应在同一入口展示', 'Inspect 默认只显示可交付内容'],
    body: String.raw`
      <div class="toolbar"><span>Checkout / Delivery</span><span class="mini-pill">Focus view</span></div>
      <div class="version-grid">
        <article class="version muted"><div class="thumb skeleton"></div><b>v10 · 探索</b><small>两栏结算实验</small></article>
        <article class="version"><div class="thumb old"><span>Archived</span></div><b>v11 · 已归档</b><small>2026-08-18</small></article>
        <article class="version ready" id="latest-card"><div class="thumb checkout"><span>READY</span><i></i><i></i><button data-action="select-latest">选择 v12</button></div><b>v12 · Ready for Dev</b><small>地址校验与错误状态已补齐</small></article>
      </div>
      <div class="change-log"><b>v12 变更</b><span>＋ 地址错误态</span><span>＋ 移动端按钮固定底部</span><span>△ Token 更新</span></div>`,
    script: String.raw`
      $('[data-action="select-latest"]').addEventListener('click', function(){
        $('#latest-card').classList.add('chosen');
        status('已选择 Checkout v12 · Ready for Dev；可进入开发检查。');
      });`
  },
  {
    id: 'fe-02', file: 'fe-02-layout-inspect.html', role: '前端工程师',
    title: '把画面读成响应式布局', label: 'Layout Inspect',
    intro: '同一个卡片可以是固定宽，也可以 Fill container。切换尺寸意图，观察 CSS-like 输出变化。',
    goal: '让前端读取布局语义，而不是对着静态截图猜 Flex 和宽度。',
    steps: ['查看当前 Fixed 设置', '切换为 Fill container', '观察画面与 CSS 输出'],
    learn: ['P0 需要横/纵、gap、padding、align', '尺寸至少区分 Fixed / Hug / Fill', 'Inspect 数据由文档派生'],
    body: String.raw`
      <div class="layout-lab">
        <div class="canvas-box"><div class="product-card" id="product-card"><span class="art">P</span><div><b>Polaris Pro</b><small>本地优先设计工具</small></div><button>了解更多</button></div></div>
        <div class="inspect-panel"><b>Auto Layout</b><div><span>Direction</span><code>row</code></div><div><span>Gap</span><code>16px</code></div><div><span>Padding</span><code>16px</code></div><div><span>Width</span><button data-action="toggle-sizing" id="sizing-button">Fixed 420</button></div></div>
      </div>
      <pre class="code-output" id="css-output">display: flex;
gap: 16px;
padding: 16px;
width: 420px;</pre>`,
    script: String.raw`
      var fill = false;
      $('[data-action="toggle-sizing"]').addEventListener('click', function(){
        fill = !fill;
        $('#product-card').classList.toggle('is-fill', fill);
        $('#sizing-button').textContent = fill ? 'Fill container' : 'Fixed 420';
        $('#css-output').textContent = 'display: flex;\ngap: 16px;\npadding: 16px;\nwidth: ' + (fill ? '100%;' : '420px;');
        status(fill ? '尺寸意图已切换：width: 100% · Fill container。' : '尺寸意图已切换：width: 420px · Fixed。');
      });`
  },
  {
    id: 'fe-03', file: 'fe-03-component-map.html', role: '前端工程师',
    title: '从设计组件映射到生产代码', label: 'Component Map',
    intro: '改变设计变体，查看真实组件 Props 和代码片段如何同步更新。',
    goal: '避免把已有 Button 重新写成一堆 div 和硬编码样式。',
    steps: ['选择 Danger 变体', '查看预览状态', '读取组件路径和 Props'],
    learn: ['设计节点需要 componentId 与 variant', '代码引用独立保存为 codeRef', '生成代码优先复用真实组件'],
    body: String.raw`
      <div class="component-lab">
        <div class="preview-pane"><small>Figma component</small><button class="ui-button" id="mapped-button">删除项目</button><div class="variant-actions"><button data-action="variant-primary">Primary</button><button data-action="variant-danger">Danger</button><button data-action="variant-disabled">Disabled</button></div></div>
        <div class="mapping"><b>Code Connect</b><p><span>Design</span><code>Button / tone=danger</code></p><p><span>Source</span><code>src/ui/Button.vue</code></p><p><span>Props</span><code>tone · disabled · label</code></p></div>
      </div>
      <pre class="code-output" id="component-code">import Button from '@/ui/Button.vue'

&lt;Button tone="primary"&gt;删除项目&lt;/Button&gt;</pre>`,
    script: String.raw`
      function setVariant(name){
        var button = $('#mapped-button');
        button.className = 'ui-button ' + name;
        button.disabled = name === 'disabled';
        var prop = name === 'disabled' ? 'disabled' : 'tone="' + name + '"';
        $('#component-code').textContent = "import Button from '@/ui/Button.vue'\n\n<Button " + prop + ">删除项目</Button>";
        status('组件映射已更新：' + prop + ' · src/ui/Button.vue');
      }
      $('[data-action="variant-primary"]').onclick=function(){setVariant('primary')};
      $('[data-action="variant-danger"]').onclick=function(){setVariant('danger')};
      $('[data-action="variant-disabled"]').onclick=function(){setVariant('disabled')};`
  },
  {
    id: 'fe-04', file: 'fe-04-token-alias.html', role: '前端工程师',
    title: '追踪 Token、Alias 与主题模式', label: 'Token Alias',
    intro: '切换明暗主题，查看同一个语义 Token 如何解析到不同原始颜色和代码语法。',
    goal: '前端复制语义变量，而不是从画布拿一个脱离上下文的 Hex。',
    steps: ['观察 Light 模式解析链', '切换 Dark 模式', '比较原始值与 CSS 语法'],
    learn: ['Token 需要语义名、alias、mode', 'Inspect 同时显示变量名与 resolved value', '平台代码语法不能与显示名称混为一谈'],
    body: String.raw`
      <div class="token-demo" id="token-demo"><div class="token-surface"><span>Surface / Card</span><b>支付成功</b><p>订单已进入处理队列。</p></div><button data-action="toggle-theme" id="theme-button">切换到 Dark</button></div>
      <div class="alias-chain"><div><small>Semantic</small><b>surface/card</b></div><i>→</i><div><small>Alias</small><b id="alias-name">neutral/0</b></div><i>→</i><div><small>Resolved</small><b id="resolved-value">#FFFFFF</b></div></div>
      <pre class="code-output" id="token-code">background: var(--surface-card, #FFFFFF);</pre>`,
    script: String.raw`
      var dark=false;
      $('[data-action="toggle-theme"]').onclick=function(){
        dark=!dark; $('#token-demo').classList.toggle('dark',dark);
        $('#theme-button').textContent=dark?'切换到 Light':'切换到 Dark';
        $('#alias-name').textContent=dark?'neutral/950':'neutral/0';
        $('#resolved-value').textContent=dark?'#161616':'#FFFFFF';
        $('#token-code').textContent='background: var(--surface-card, '+(dark?'#161616':'#FFFFFF')+');';
        status((dark?'Dark':'Light')+' 模式：surface/card → '+(dark?'neutral/950 → #161616':'neutral/0 → #FFFFFF'));
      };`
  },
  {
    id: 'fe-05', file: 'fe-05-asset-export.html', role: '前端工程师',
    title: '按预设导出真正可用的素材', label: 'Asset Export',
    intro: '选择节点级导出预设，模拟批量生成图标、位图和高倍资源清单。',
    goal: '让素材具备正确格式、倍率、尺寸和命名，而不是让前端截图。',
    steps: ['检查三项素材预设', '点击批量导出', '读取生成清单'],
    learn: ['Export Preset 应属于节点', '支持 SVG 与 1x/2x/3x 位图倍率', '导出清单必须保留稳定命名'],
    body: String.raw`
      <div class="asset-list"><label><input type="checkbox" checked><span class="asset-icon vector">◇</span><b>icon-search</b><small>SVG · Outline</small></label><label><input type="checkbox" checked><span class="asset-icon image">IMG</span><b>cover-product</b><small>PNG · 1x / 2x</small></label><label><input type="checkbox" checked><span class="asset-icon vector">P</span><b>logo-polaris</b><small>SVG · Minify</small></label></div>
      <button class="main-action" data-action="export-assets">导出选中素材</button>
      <div class="export-result" id="export-result"><span>等待导出…</span></div>`,
    script: String.raw`
      $('[data-action="export-assets"]').onclick=function(){
        var count=$$('.asset-list input:checked').length;
        $('#export-result').innerHTML='<b>export/</b><span>icon-search.svg</span><span>cover-product@1x.png</span><span>cover-product@2x.png</span><span>logo-polaris.svg</span>';
        status('已生成 '+count+' 个素材的导出任务；输出目录 export/。');
      };`
  },
  {
    id: 'fe-06', file: 'fe-06-behavior-inspect.html', role: '前端工程师',
    title: '检查静态画面背后的行为', label: 'Behavior Inspect',
    intro: '选择一个原型连接，读取触发、动作、目标、转场和滚动约束。',
    goal: '把点击、浮层、滚动和状态变化变成前端可以逐项实现的规则。',
    steps: ['选择 Overlay 连接', '查看行为详情', '对照结构化四元组'],
    learn: ['原型规则必须挂到稳定节点 ID', 'Inspect 应显示完整触发与动画参数', '行为和视觉属性属于同一交付上下文'],
    body: String.raw`
      <div class="behavior-map"><div class="screen"><b>商品详情</b><button>加入购物车</button><span class="hotspot">1</span></div><svg viewBox="0 0 180 90" aria-label="连接箭头"><path d="M10 45 C70 0 105 90 170 45"/><path d="m160 37 10 8-10 8"/></svg><div class="screen overlay"><b>确认加入？</b><button data-action="inspect-overlay">查看连接</button></div></div>
      <div class="behavior-detail" id="behavior-detail"><div><span>Trigger</span><b>—</b></div><div><span>Action</span><b>—</b></div><div><span>Target</span><b>—</b></div><div><span>Transition</span><b>—</b></div></div>`,
    script: String.raw`
      $('[data-action="inspect-overlay"]').onclick=function(){
        $('#behavior-detail').innerHTML='<div><span>Trigger</span><b>On click</b></div><div><span>Action</span><b>Open Overlay</b></div><div><span>Target</span><b>cart-confirm</b></div><div><span>Transition</span><b>Move in · 240ms · ease-out</b></div>';
        status('已检查 Overlay：On click → Open Overlay → cart-confirm。');
      };`
  },
  {
    id: 'fe-07', file: 'fe-07-annotations.html', role: '前端工程师',
    title: '按类别读取上下文标注', label: 'Annotations',
    intro: '过滤开发、交互和无障碍标注，查看设计图上无法仅靠属性表达的要求。',
    goal: '减少散落在聊天、便签和口头说明里的实现细节。',
    steps: ['查看全部四条标注', '筛选 Accessibility', '读取键盘与读屏要求'],
    learn: ['标注应绑定节点而不是坐标', '分类至少覆盖开发、交互、无障碍、内容', '属性变化后标注引用仍需保持有效'],
    body: String.raw`
      <div class="annotation-tools"><button data-action="filter-all">全部</button><button data-action="filter-accessibility">Accessibility</button><button data-action="filter-interaction">Interaction</button></div>
      <div class="annotated-form"><label>邮箱<input value="user@example.com"></label><button>继续</button><span class="annotation development" data-category="development">① 使用现有 FormField</span><span class="annotation accessibility" data-category="accessibility">② Label 与输入框关联</span><span class="annotation accessibility" data-category="accessibility">③ 错误信息使用 aria-live</span><span class="annotation interaction" data-category="interaction">④ Enter 触发提交</span></div>`,
    script: String.raw`
      function filter(name){
        $$('.annotation').forEach(function(el){el.hidden=name!=='all'&&el.dataset.category!==name});
        var visible=$$('.annotation:not([hidden])').length;
        var label=name==='accessibility'?'无障碍':name==='interaction'?'交互':'全部';
        status('当前显示 '+visible+' 条'+label+'标注。');
      }
      $('[data-action="filter-all"]').onclick=function(){filter('all')};
      $('[data-action="filter-accessibility"]').onclick=function(){filter('accessibility')};
      $('[data-action="filter-interaction"]').onclick=function(){filter('interaction')};`
  },
  {
    id: 'fe-08', file: 'fe-08-mcp-context.html', role: '前端工程师',
    title: '为 AI 编码代理生成设计上下文', label: 'MCP Context',
    intro: '把选中 Frame 转换为结构化上下文，而不是把一张截图丢给 AI 猜测。',
    goal: '让编码代理拿到节点语义、布局、Token、组件引用和设计标注。',
    steps: ['查看选中的登录卡片', '生成 Design Context', '比较结构信息与视觉截图'],
    learn: ['MCP 是上下文接口，不是生产代码保证', '稳定语义名比 Frame123 更有用', '组件映射与 Token 会提升翻译质量'],
    body: String.raw`
      <div class="mcp-grid"><div class="login-frame"><small>Frame: auth/login-card</small><h3>欢迎回来</h3><input placeholder="邮箱"><input placeholder="密码"><button>登录</button></div><div class="agent-pane"><b>Agent context</b><pre id="mcp-json">等待读取 Frame…</pre><button class="main-action" data-action="generate-context">生成上下文</button></div></div>`,
    script: String.raw`
      $('[data-action="generate-context"]').onclick=function(){
        $('#mcp-json').textContent=JSON.stringify({frame:'auth/login-card',layout:{direction:'column',gap:12,padding:24},nodes:[{type:'text',role:'heading'},{type:'input',name:'email'},{type:'input',name:'password'},{type:'component',ref:'Button/primary'}],tokens:['surface/card','space/12','action/primary']},null,2);
        status('已生成 4 个节点、3 个 Token 和 1 个组件引用的 Design Context。');
      };`
  },
  {
    id: 'ix-01', file: 'ix-01-user-flow.html', role: '交互工程师',
    title: '从用户目标建立成功与失败路径', label: 'User Flow',
    intro: '选择地址校验失败分支，观察一个任务 Flow 如何记录入口、决策点和终点。',
    goal: '在画高保真页面前先发现缺失步骤和错误路径。',
    steps: ['从 Checkout 入口开始', '选择地址无效分支', '查看失败路径与恢复动作'],
    learn: ['一个 Flow 聚焦一个用户目标', '决策点必须有两条以上结果', '失败路径也需要可恢复终点'],
    body: String.raw`
      <div class="flow-board"><div class="flow-node start">开始<br><small>结算</small></div><i>→</i><div class="flow-node">填写地址</div><i>→</i><div class="flow-node decision">地址有效？<div><button data-action="choose-success">是</button><button data-action="choose-failure">否</button></div></div><i>→</i><div class="flow-node" id="flow-end">等待选择</div></div>
      <div class="flow-summary" id="flow-summary">目标：完成结算 · 起点：购物车 · 当前未选择分支</div>`,
    script: String.raw`
      $('[data-action="choose-success"]').onclick=function(){ $('#flow-end').innerHTML='支付<small>成功路径</small>'; $('#flow-summary').textContent='结算 → 地址 → 支付 → 完成'; status('已选择成功路径：进入支付并完成订单。') };
      $('[data-action="choose-failure"]').onclick=function(){ $('#flow-end').innerHTML='修正地址<small>可恢复</small>'; $('#flow-summary').textContent='结算 → 地址 → 校验失败 → 修正地址'; status('已选择失败路径：显示错误，并允许用户修正地址。') };`
  },
  {
    id: 'ix-02', file: 'ix-02-state-inventory.html', role: '交互工程师',
    title: '补齐页面和组件状态清单', label: 'State Inventory',
    intro: '在默认、加载、空、错误和成功状态之间切换，体会“只画 Happy Path”遗漏了什么。',
    goal: '在开发前明确边界状态、文案和用户恢复动作。',
    steps: ['查看默认状态', '切换到错误状态', '检查错误文案和重试动作'],
    learn: ['状态名称应稳定且可枚举', '错误态必须包含恢复动作', 'P0 用显式状态，P1 再用组件变体复用'],
    body: String.raw`
      <div class="state-tabs"><button data-action="state-default">Default</button><button data-action="state-loading">Loading</button><button data-action="state-empty">Empty</button><button data-action="state-error">Error</button><button data-action="state-success">Success</button></div>
      <div class="state-preview" id="state-preview"><span class="state-art">◎</span><h3>准备同步</h3><p>点击同步获取最新设计文件。</p><button>开始同步</button></div>`,
    script: String.raw`
      var states={
        default:['◎','准备同步','点击同步获取最新设计文件。','开始同步'],
        loading:['◌','正在同步','正在获取 12 个资源…','取消'],
        empty:['□','暂无文件','这个空间还没有设计文件。','新建设计'],
        error:['!','同步失败','网络中断，已保留本地修改。','重新尝试'],
        success:['✓','同步完成','12 个资源已是最新版本。','查看文件']
      };
      function showState(name){var x=states[name];$('#state-preview').innerHTML='<span class="state-art">'+x[0]+'</span><h3>'+x[1]+'</h3><p>'+x[2]+'</p><button>'+x[3]+'</button>';status('当前为'+(name==='error'?'错误状态':name+' 状态')+'：'+x[2])}
      $$('.state-tabs button').forEach(function(b){b.onclick=function(){showState(b.dataset.action.replace('state-',''))}});`
  },
  {
    id: 'ix-03', file: 'ix-03-interaction-rule.html', role: '交互工程师',
    title: '组合触发、动作、目标与转场', label: 'Interaction Rule',
    intro: '用四个字段构建一条结构化原型规则，并生成开发可检查的摘要。',
    goal: '把“点这里弹出来”变成没有歧义的行为规格。',
    steps: ['选择 On click', '确认 Open overlay 与目标', '应用规则并查看摘要'],
    learn: ['规则采用 trigger/action/target/transition', '动效至少保存 duration 与 easing', '同一规则既驱动 Preview 也供 Inspect 读取'],
    body: String.raw`
      <div class="rule-builder"><label>Trigger<select id="trigger"><option>On click</option><option>On hover</option><option>After delay</option></select></label><label>Action<select id="action"><option>Open overlay</option><option>Navigate to</option><option>Back</option></select></label><label>Target<select id="target"><option>cart-confirm</option><option>checkout</option></select></label><label>Transition<select id="transition"><option>Move in · 240ms</option><option>Dissolve · 180ms</option><option>Instant</option></select></label></div>
      <button class="main-action" data-action="apply-rule">应用原型规则</button><div class="rule-output" id="rule-output">尚未应用</div>`,
    script: String.raw`
      $('[data-action="apply-rule"]').onclick=function(){
        var value=$('#trigger').value+' → '+$('#action').value+' → '+$('#target').value+' · '+$('#transition').value;
        $('#rule-output').textContent=value; status('规则已应用：'+value);
      };`
  },
  {
    id: 'ix-04', file: 'ix-04-overlay-scroll.html', role: '交互工程师',
    title: '体验 Overlay 与 Sticky 滚动', label: 'Overlay + Scroll',
    intro: '在手机页面中滚动并打开确认浮层，观察背景、位置和关闭规则。',
    goal: '在原型中明确抽屉、确认框和固定导航等空间行为。',
    steps: ['滚动商品页面观察 Sticky 标题', '点击加入购物车', '关闭 Overlay 返回原位置'],
    learn: ['Overlay 需要位置、背景、关闭方式', 'Scroll / Fixed / Sticky 是不同语义', '原型可选择是否保持滚动位置'],
    body: String.raw`
      <div class="phone"><div class="phone-scroll"><header>商品详情 <small>Sticky</small></header><div class="hero-product">P</div><h3>Polaris 桌面版</h3><p>本地优先、结构化画布、离线导出。</p><div class="filler"></div><button data-action="open-overlay">加入购物车</button></div><div class="modal-backdrop" id="modal" hidden><div class="modal"><b>已加入购物车</b><p>是否现在去结算？</p><button>去结算</button><button data-action="close-overlay">继续浏览</button></div></div></div>`,
    script: String.raw`
      $('[data-action="open-overlay"]').onclick=function(){ $('#modal').hidden=false; status('Overlay 已打开：底部居中、背景遮罩、可点击“继续浏览”关闭。') };
      $('[data-action="close-overlay"]').onclick=function(){ $('#modal').hidden=true; status('Overlay 已关闭；保留当前滚动位置。') };`
  },
  {
    id: 'ix-05', file: 'ix-05-interactive-component.html', role: '交互工程师',
    title: '用交互组件复用状态变化', label: 'Interactive Component',
    intro: '点击 Checkbox 实例，观察组件从 Default 变为 Checked，而不跳转到另一张页面。',
    goal: '减少重复页面和“连线面条”，让基础状态逻辑随组件实例复用。',
    steps: ['点击 Checkbox', '观察 Variant 变化', '再次点击恢复 Default'],
    learn: ['交互定义在组件主节点', '实例继承 Change-to 规则', '复杂页面组合不再指数复制'],
    body: String.raw`
      <div class="component-set"><div class="variant-card"><small>Variant = false</small><span class="checkbox-demo"></span></div><div class="variant-card"><small>Variant = true</small><span class="checkbox-demo checked">✓</span></div></div>
      <button class="check-row" data-action="toggle-check" id="check-instance"><span></span><b>接收版本更新通知</b></button><div class="instance-meta">Instance · NotificationCheckbox · state=<b id="check-state">false</b></div>`,
    script: String.raw`
      var checked=false;
      $('[data-action="toggle-check"]').onclick=function(){checked=!checked;$('#check-instance').classList.toggle('checked',checked);$('#check-instance span').textContent=checked?'✓':'';$('#check-state').textContent=String(checked);status(checked?'组件实例已选中：Change to → Checked。':'组件实例已取消：Change to → Default。')};`
  },
  {
    id: 'ix-06', file: 'ix-06-variables-logic.html', role: '交互工程师',
    title: '用变量和条件模拟购物车逻辑', label: 'Variables + Logic',
    intro: '添加商品，观察 itemCount、total 和结算按钮状态由变量共同驱动。',
    goal: '在开发前验证带数据状态的分支与反馈，而不是为每个数量复制页面。',
    steps: ['点击加入购物车', '观察数量与总价变化', '清空后比较按钮状态'],
    learn: ['变量有 number/string/boolean 等类型', '表达式负责派生 total', '高级逻辑容易膨胀，因此属于 P2'],
    body: String.raw`
      <div class="cart-demo"><div class="cart-product"><span>P</span><div><b>Polaris License</b><small>¥199 / 件</small></div><button data-action="add-item">加入</button></div><div class="cart-summary"><p>itemCount <b id="item-count">0</b></p><p>total <b>¥<span id="cart-total">0</span></b></p><button id="checkout-button" disabled>去结算</button><button data-action="clear-cart">清空</button></div></div>
      <pre class="code-output">total = itemCount * unitPrice
canCheckout = itemCount &gt; 0</pre>`,
    script: String.raw`
      var count=0;
      function renderCart(){$('#item-count').textContent=count;$('#cart-total').textContent=count*199;$('#checkout-button').disabled=count===0;status(count+' 件商品 · 总价 ¥'+(count*199)+' · canCheckout='+String(count>0))}
      $('[data-action="add-item"]').onclick=function(){count++;renderCart()};
      $('[data-action="clear-cart"]').onclick=function(){count=0;renderCart()};`
  },
  {
    id: 'ix-07', file: 'ix-07-share-test.html', role: '交互工程师',
    title: '分享测试任务并收集反馈', label: 'Share + Test',
    intro: '模拟给测试参与者一个 Prototype-only 链接，并把反馈钉在当前步骤。',
    goal: '围绕明确任务收集可执行反馈，而不是只问“你觉得好看吗”。',
    steps: ['阅读测试任务', '完成原型步骤', '添加一条定位反馈'],
    learn: ['Flow 描述应包含测试任务', '反馈绑定当前页面或节点', '评论、解决状态和迭代形成闭环'],
    body: String.raw`
      <div class="test-shell"><aside><b>测试任务</b><p>请在不返回首页的情况下找到“导出 SVG”。</p><small>Flow：素材导出</small></aside><div class="prototype-view"><div class="fake-nav">文件　编辑　导出</div><div class="test-card"><b>导出设计</b><button>PNG</button><button>SVG</button><button>HTML</button></div><span class="comment-pin" id="comment-pin" hidden>1</span></div></div>
      <div class="feedback-row"><input id="feedback-input" value="SVG 入口不够突出"><button data-action="add-feedback">添加定位反馈</button></div>`,
    script: String.raw`
      var feedback=0;
      $('[data-action="add-feedback"]').onclick=function(){feedback++;$('#comment-pin').hidden=false;$('#comment-pin').textContent=feedback;status('已记录 '+feedback+' 条反馈：'+$('#feedback-input').value)};`
  },
  {
    id: 'ix-08', file: 'ix-08-motion-inspect.html', role: '交互工程师',
    title: '检查关键帧、时长与 Easing', label: 'Motion Inspect',
    intro: '选择 600ms 关键帧并播放，观察位置、缩放和透明度参数如何成为开发规格。',
    goal: '让动效从“看起来差不多”变成可检查、可复制的时间参数。',
    steps: ['选择 600ms 关键帧', '读取属性和 easing', '播放完整转场'],
    learn: ['关键帧依赖稳定节点匹配', '开发至少需要 duration 与 easing', '复杂时间线与状态机应该后置'],
    body: String.raw`
      <div class="motion-stage"><div class="motion-object" id="motion-object">P</div><div class="motion-spec" id="motion-spec"><span>Node: success-mark</span><b>0ms · x 20 · opacity 0</b><small>cubic-bezier(.2,.8,.2,1)</small></div></div>
      <div class="timeline"><button data-action="keyframe-start"><b>0</b><span></span></button><i></i><button data-action="select-keyframe"><b>600ms</b><span></span></button></div><button class="main-action" data-action="play-motion">播放动效</button>`,
    script: String.raw`
      function keyframe(end){$('#motion-object').classList.toggle('at-end',end);$('#motion-spec').innerHTML=end?'<span>Node: success-mark</span><b>600ms · x 240 · opacity 1</b><small>cubic-bezier(.2,.8,.2,1)</small>':'<span>Node: success-mark</span><b>0ms · x 20 · opacity 0</b><small>cubic-bezier(.2,.8,.2,1)</small>';status(end?'已选择 600ms 关键帧：x=240、scale=1、opacity=1。':'已选择 0ms 关键帧：x=20、scale=.65、opacity=0。')}
      $('[data-action="select-keyframe"]').onclick=function(){keyframe(true)};
      $('[data-action="keyframe-start"]').onclick=function(){keyframe(false)};
      $('[data-action="play-motion"]').onclick=function(){keyframe(false);requestAnimationFrame(function(){setTimeout(function(){keyframe(true)},80)});status('正在播放：600ms · cubic-bezier(.2,.8,.2,1)。')};`
  }
];

const commonCSS = String.raw`
  :root{--bg:#070a10;--panel:#101722;--panel2:#151f2e;--text:#f5f8fc;--muted:#94a3b8;--line:rgba(255,255,255,.1);--blue:#68b4ff;--cyan:#59e3cd;--violet:#a98bff;--pink:#f58ac8;--amber:#ffc66b;--green:#72e59d;--red:#ff7f8d;--shadow:0 24px 80px rgba(0,0,0,.36)}
  *{box-sizing:border-box}html{color-scheme:dark}body{margin:0;min-height:100vh;color:var(--text);background:radial-gradient(circle at 10% -10%,rgba(104,180,255,.17),transparent 28rem),radial-gradient(circle at 90% 5%,rgba(169,139,255,.12),transparent 26rem),var(--bg);font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;line-height:1.55}button,input,select{font:inherit}button{cursor:pointer}.shell{width:min(1180px,calc(100% - 32px));margin:auto}.topbar{position:sticky;top:0;z-index:50;border-bottom:1px solid var(--line);background:rgba(7,10,16,.86);backdrop-filter:blur(16px)}.nav{min-height:62px;display:flex;align-items:center;justify-content:space-between;gap:16px}.brand,.back{display:flex;align-items:center;gap:10px;text-decoration:none}.mark{width:31px;height:31px;display:grid;place-items:center;border-radius:9px;color:#061118;font-weight:900;background:linear-gradient(135deg,var(--cyan),var(--blue))}.back{color:var(--muted);font-size:13px}.back:hover{color:#fff}.hero{padding:54px 0 28px}.eyebrow{color:var(--cyan);font-size:11px;font-weight:800;letter-spacing:.14em;text-transform:uppercase}.hero h1{max-width:840px;margin:12px 0 10px;font-size:clamp(34px,5.5vw,62px);line-height:1.05;letter-spacing:-.05em}.hero p{max-width:780px;margin:0;color:#b8c5d6;font-size:17px}.demo-layout{display:grid;grid-template-columns:240px minmax(0,1fr) 250px;gap:14px;padding:18px 0 60px}.side,.stage{border:1px solid var(--line);border-radius:19px;background:rgba(16,23,34,.82)}.side{padding:19px}.side h2{margin:0 0 9px;font-size:15px}.side p,.side li{color:var(--muted);font-size:12px}.side ol,.side ul{margin:0;padding-left:18px}.side li{padding:4px 0}.stage{min-height:570px;overflow:hidden}.stage-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:13px 16px;border-bottom:1px solid var(--line);color:var(--muted);font-size:11px}.role-pill,.mini-pill{padding:4px 8px;border:1px solid rgba(89,227,205,.22);border-radius:999px;color:var(--cyan);background:rgba(89,227,205,.07)}.stage-body{min-height:445px;padding:24px;background:linear-gradient(145deg,rgba(21,31,46,.8),rgba(10,15,24,.9))}.status{min-height:62px;padding:15px 18px;border-top:1px solid var(--line);color:#cbd8e8;background:rgba(104,180,255,.055);font-size:12px}.status:before{content:'RESULT';margin-right:10px;color:var(--blue);font:800 10px/1 ui-monospace,monospace}.pager{display:flex;justify-content:space-between;gap:12px;padding:0 0 70px}.pager a{padding:9px 12px;border:1px solid var(--line);border-radius:10px;color:var(--muted);text-decoration:none;font-size:12px}.pager a:hover{color:#fff;border-color:rgba(104,180,255,.35)}
  .toolbar,.change-log,.annotation-tools,.feedback-row{display:flex;align-items:center;gap:9px;flex-wrap:wrap}.toolbar{justify-content:space-between;margin-bottom:18px}.version-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}.version{padding:12px;border:1px solid var(--line);border-radius:14px;background:rgba(255,255,255,.025)}.version.muted{opacity:.48}.version b,.version small{display:block}.version small{color:var(--muted)}.thumb{position:relative;height:180px;margin-bottom:10px;border-radius:9px;background:#eef3fb}.thumb span{position:absolute;top:9px;right:9px;padding:3px 6px;border-radius:6px;color:#fff;background:#46546b;font-size:9px}.thumb button{position:absolute;left:12px;right:12px;bottom:12px;padding:8px;border:0;border-radius:8px;color:#051119;font-weight:800;background:var(--cyan)}.thumb i{display:block;width:70%;height:18px;margin:18px;border-radius:5px;background:#cfd9e8}.ready{border-color:rgba(114,229,157,.35)}.ready .thumb span{background:#16834c}.version.chosen{box-shadow:0 0 0 2px var(--green)}.change-log{margin-top:16px;padding:12px;border-radius:12px;background:rgba(255,255,255,.04);font-size:11px}.change-log span{color:var(--muted)}
  .layout-lab,.component-lab,.mcp-grid,.cart-demo,.test-shell{display:grid;grid-template-columns:1fr 230px;gap:14px}.canvas-box,.preview-pane,.mapping,.agent-pane{padding:17px;border:1px solid var(--line);border-radius:14px;background:rgba(7,10,16,.45)}.product-card{width:420px;max-width:100%;display:flex;align-items:center;gap:16px;padding:16px;border-radius:14px;color:#142033;background:#f4f7fb;transition:.35s}.product-card.is-fill{width:100%}.product-card .art,.cart-product>span{width:48px;height:48px;display:grid;place-items:center;border-radius:12px;color:#061219;font-weight:900;background:linear-gradient(135deg,var(--cyan),var(--blue))}.product-card small,.product-card b{display:block}.product-card button{margin-left:auto;padding:8px;border:0;border-radius:8px}.inspect-panel{padding:14px;border-radius:14px;background:#090e17}.inspect-panel>div{display:flex;justify-content:space-between;padding:9px 0;border-bottom:1px solid var(--line);font-size:11px}.inspect-panel button,.variant-actions button,.annotation-tools button,.state-tabs button{padding:6px 8px;border:1px solid var(--line);border-radius:8px;color:#dce7f6;background:rgba(255,255,255,.04)}.code-output{overflow:auto;margin:14px 0 0;padding:15px;border:1px solid var(--line);border-radius:12px;color:#b9d7ff;background:#080c14;font:11px/1.65 ui-monospace,monospace}.preview-pane{display:grid;place-items:center;gap:16px}.preview-pane small{color:var(--muted)}.ui-button{padding:12px 18px;border:0;border-radius:10px;color:#071019;font-weight:800;background:var(--blue)}.ui-button.danger{color:#fff;background:var(--red)}.ui-button.disabled{color:#778397;background:#2b3441}.mapping p{display:flex;flex-direction:column;margin:11px 0}.mapping span{color:var(--muted);font-size:10px}
  .token-demo{display:flex;justify-content:space-between;align-items:end;gap:16px;padding:22px;border-radius:16px;background:#e9eef6}.token-demo.dark{background:#161616}.token-surface{padding:18px;border-radius:12px;color:#152033;background:#fff}.dark .token-surface{color:#edf3fa;background:#242424}.token-surface span,.token-surface b{display:block}.token-surface p{margin:5px 0}.token-demo button,.main-action{padding:10px 13px;border:0;border-radius:10px;color:#071018;font-weight:800;background:linear-gradient(135deg,var(--cyan),var(--blue))}.alias-chain{display:grid;grid-template-columns:1fr auto 1fr auto 1fr;align-items:center;gap:9px;margin-top:16px}.alias-chain div{padding:13px;border:1px solid var(--line);border-radius:11px}.alias-chain small,.alias-chain b{display:block}.alias-chain small{color:var(--muted)}.alias-chain i{color:var(--blue)}
  .asset-list{display:grid;gap:9px;margin-bottom:15px}.asset-list label{display:grid;grid-template-columns:auto 44px 1fr auto;align-items:center;gap:12px;padding:12px;border:1px solid var(--line);border-radius:12px}.asset-list b,.asset-list small{display:block}.asset-list small{color:var(--muted)}.asset-icon{width:42px;height:42px;display:grid;place-items:center;border-radius:10px;background:rgba(104,180,255,.12);color:var(--blue);font-weight:800}.export-result{display:flex;flex-direction:column;gap:4px;margin-top:14px;padding:14px;border-radius:12px;background:#090e17;color:var(--muted);font:11px/1.5 ui-monospace,monospace}
  .behavior-map{display:grid;grid-template-columns:1fr 150px 1fr;align-items:center;gap:8px}.behavior-map svg{width:100%;fill:none;stroke:var(--blue);stroke-width:3}.screen{position:relative;min-height:190px;padding:18px;border-radius:16px;color:#142033;background:#f3f7fc}.screen b{display:block}.screen button{position:absolute;left:16px;right:16px;bottom:16px;padding:9px;border:0;border-radius:8px}.screen.overlay{min-height:130px;background:#dce7f6}.hotspot{position:absolute;right:-12px;top:48%;width:24px;height:24px;display:grid;place-items:center;border-radius:50%;color:#071018;background:var(--blue)}.behavior-detail{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:15px}.behavior-detail div{padding:11px;border:1px solid var(--line);border-radius:10px}.behavior-detail span,.behavior-detail b{display:block}.behavior-detail span{color:var(--muted);font-size:9px}.behavior-detail b{font-size:11px}
  .annotated-form{position:relative;max-width:440px;margin:38px auto;padding:24px;border-radius:15px;color:#142033;background:#f5f8fc}.annotated-form label,.annotated-form input{display:block;width:100%}.annotated-form input{margin:7px 0 14px;padding:10px;border:1px solid #cad4e2;border-radius:8px;color:#142033;background:#fff}.annotated-form>button{width:100%;padding:10px;border:0;border-radius:8px;color:#fff;background:#2078d4}.annotation{display:block;margin-top:8px;padding:7px 9px;border-radius:8px;color:#172233;font-size:10px;background:#ffe5a9}.annotation.accessibility{background:#bff3d2}.annotation.interaction{background:#e6d9ff}.annotation[hidden]{display:none}
  .login-frame{padding:22px;border-radius:15px;color:#162134;background:#f4f7fb}.login-frame small{color:#687790}.login-frame h3{margin:10px 0}.login-frame input,.login-frame button{display:block;width:100%;margin:8px 0;padding:10px;border:1px solid #ccd6e3;border-radius:8px}.login-frame button{color:#fff;background:#1b76d1}.agent-pane pre{min-height:240px;overflow:auto;color:#b9d7ff;font:10px/1.55 ui-monospace,monospace;white-space:pre-wrap}
  .flow-board{display:grid;grid-template-columns:1fr auto 1fr auto 1.35fr auto 1fr;align-items:center;gap:7px}.flow-node{min-height:92px;display:grid;place-items:center;padding:12px;border:1px solid var(--line);border-radius:12px;text-align:center;background:rgba(255,255,255,.04)}.flow-node.start{border-color:rgba(89,227,205,.35)}.flow-node.decision{border-color:rgba(255,198,107,.35)}.flow-node small{display:block;color:var(--muted)}.flow-node button{padding:5px 8px;border:1px solid var(--line);border-radius:7px;color:#fff;background:rgba(255,255,255,.06)}.flow-summary,.rule-output,.instance-meta{margin-top:16px;padding:13px;border:1px solid var(--line);border-radius:11px;color:#b9c7d8;background:rgba(255,255,255,.035);font-size:11px}
  .state-tabs{display:flex;gap:7px;flex-wrap:wrap}.state-preview{max-width:430px;margin:28px auto;padding:28px;border-radius:17px;text-align:center;color:#162134;background:#f4f7fb}.state-art{width:64px;height:64px;display:grid;place-items:center;margin:auto;border-radius:18px;color:#0b4d73;font-size:30px;background:#ccefff}.state-preview h3{margin:12px 0 3px}.state-preview p{margin:0 0 15px;color:#627087}.state-preview button{padding:9px 13px;border:0;border-radius:8px;color:#fff;background:#1a75d1}
  .rule-builder{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin-bottom:14px}.rule-builder label{display:flex;flex-direction:column;gap:5px;color:var(--muted);font-size:10px}.rule-builder select{padding:9px;border:1px solid var(--line);border-radius:9px;color:#eef5fd;background:#0b111b}
  .phone{position:relative;width:300px;height:480px;overflow:hidden;margin:auto;border:8px solid #232c3a;border-radius:34px;background:#eef3f9}.phone-scroll{height:100%;overflow:auto;color:#172236}.phone-scroll header{position:sticky;top:0;z-index:2;padding:13px;background:rgba(255,255,255,.94);box-shadow:0 2px 10px rgba(0,0,0,.08)}.phone-scroll header small{color:#728197}.hero-product{height:170px;display:grid;place-items:center;color:#061119;font-size:60px;font-weight:900;background:linear-gradient(135deg,#59e3cd,#68b4ff)}.phone-scroll h3,.phone-scroll p{padding:0 16px}.phone-scroll .filler{height:230px;background:linear-gradient(#fff,#e7edf5)}.phone-scroll>button{width:calc(100% - 32px);margin:16px;padding:11px;border:0;border-radius:9px;color:#fff;background:#1874cf}.modal-backdrop{position:absolute;inset:0;z-index:5;display:flex;align-items:end;padding:12px;background:rgba(10,15,24,.5)}.modal-backdrop[hidden]{display:none}.modal{width:100%;padding:18px;border-radius:18px;color:#172236;background:#fff}.modal button{width:100%;margin-top:8px;padding:9px;border:0;border-radius:8px}.modal button:first-of-type{color:#fff;background:#1874cf}
  .component-set{display:grid;grid-template-columns:1fr 1fr;gap:12px}.variant-card{display:flex;align-items:center;justify-content:space-between;padding:18px;border:1px solid var(--line);border-radius:13px}.variant-card small{color:var(--muted)}.checkbox-demo,.check-row span{width:30px;height:30px;display:grid;place-items:center;border:2px solid #77879b;border-radius:8px}.checkbox-demo.checked,.check-row.checked span{border-color:var(--blue);color:#071018;background:var(--blue)}.check-row{width:100%;display:flex;align-items:center;gap:12px;margin-top:22px;padding:16px;border:1px solid var(--line);border-radius:13px;color:#fff;background:rgba(255,255,255,.04)}
  .cart-product,.cart-summary{padding:17px;border:1px solid var(--line);border-radius:14px}.cart-product{display:flex;align-items:center;gap:12px}.cart-product b,.cart-product small{display:block}.cart-product small{color:var(--muted)}.cart-product button{margin-left:auto;padding:8px;border:0;border-radius:8px}.cart-summary p{display:flex;justify-content:space-between}.cart-summary button{width:100%;margin-top:7px;padding:9px;border:0;border-radius:8px}.cart-summary button:disabled{color:#748196;background:#28313d}
  .test-shell{grid-template-columns:190px 1fr}.test-shell aside{padding:16px;border-radius:12px;background:#090e17}.test-shell aside p,.test-shell aside small{color:var(--muted);font-size:11px}.prototype-view{position:relative;min-height:300px;border-radius:13px;color:#172236;background:#eef3f9}.fake-nav{padding:12px;border-bottom:1px solid #d3dce8}.test-card{max-width:280px;margin:50px auto;padding:18px;border-radius:13px;background:#fff;box-shadow:0 10px 30px rgba(19,33,54,.12)}.test-card button{padding:8px;margin:4px;border:1px solid #c8d4e3;border-radius:7px;color:#172236;background:#f7f9fc}.comment-pin{position:absolute;right:26px;top:115px;width:28px;height:28px;display:grid;place-items:center;border-radius:50%;color:#fff;background:#8a61df}.feedback-row{margin-top:14px}.feedback-row input{flex:1;min-width:180px;padding:10px;border:1px solid var(--line);border-radius:9px;color:#fff;background:#090e17}.feedback-row button{padding:10px;border:0;border-radius:9px}
  .motion-stage{position:relative;height:300px;overflow:hidden;border-radius:15px;background:linear-gradient(135deg,#121d2d,#19263a)}.motion-object{position:absolute;left:20px;top:90px;width:84px;height:84px;display:grid;place-items:center;border-radius:24px;color:#061118;font-size:34px;font-weight:900;opacity:.18;transform:scale(.65);background:linear-gradient(135deg,var(--cyan),var(--blue));transition:all .6s cubic-bezier(.2,.8,.2,1)}.motion-object.at-end{left:calc(100% - 110px);opacity:1;transform:scale(1)}.motion-spec{position:absolute;left:16px;right:16px;bottom:14px;display:flex;justify-content:space-between;gap:8px;padding:11px;border:1px solid var(--line);border-radius:9px;color:#bac8d9;background:rgba(5,9,15,.76);font-size:10px}.timeline{display:flex;align-items:center;margin:14px 0}.timeline button{border:0;color:#fff;background:transparent}.timeline button span{display:block;width:16px;height:16px;margin:auto;border:4px solid var(--blue);border-radius:50%;background:#08101a}.timeline i{height:2px;flex:1;background:linear-gradient(90deg,var(--blue),var(--violet))}
  @media(max-width:900px){.demo-layout{grid-template-columns:1fr}.side{order:2}.stage{order:1}.demo-layout .side:last-child{order:3}.version-grid{grid-template-columns:1fr}.thumb{height:140px}.layout-lab,.component-lab,.mcp-grid,.cart-demo,.test-shell{grid-template-columns:1fr}.behavior-map{grid-template-columns:1fr}.behavior-map svg{height:80px;transform:rotate(90deg)}.behavior-detail{grid-template-columns:1fr 1fr}.flow-board{grid-template-columns:1fr}.flow-board>i{transform:rotate(90deg);text-align:center}.motion-spec{flex-direction:column}.alias-chain{grid-template-columns:1fr}.alias-chain i{transform:rotate(90deg);text-align:center}}
  @media(max-width:560px){.shell{width:min(100% - 20px,1180px)}.hero{padding-top:38px}.hero h1{font-size:38px}.hero p{font-size:15px}.stage-body{padding:14px}.rule-builder,.component-set{grid-template-columns:1fr}.behavior-detail{grid-template-columns:1fr}.product-card{align-items:flex-start;flex-wrap:wrap}.product-card button{margin-left:64px}.phone{width:100%}.pager{flex-direction:column}.motion-stage{height:330px}}
`;

const indexCSS = String.raw`
  ${commonCSS}
  .index-hero{padding:82px 0 46px}.index-hero h1{max-width:900px;margin:14px 0 14px;font-size:clamp(44px,7vw,78px);line-height:1.02;letter-spacing:-.055em}.gradient{color:transparent;background:linear-gradient(100deg,#fff,var(--blue) 52%,var(--cyan));-webkit-background-clip:text;background-clip:text}.index-hero p{max-width:760px;margin:0;color:#b7c4d5;font-size:18px}.summary{display:grid;grid-template-columns:repeat(4,1fr);gap:11px;margin-top:38px}.summary div{padding:17px;border:1px solid var(--line);border-radius:14px;background:rgba(16,23,34,.75)}.summary b{display:block;font-size:22px}.summary span{color:var(--muted);font-size:11px}.catalog{padding:38px 0 80px}.catalog-head{display:flex;align-items:end;justify-content:space-between;gap:20px;margin:36px 0 15px}.catalog-head h2{margin:0;font-size:28px}.catalog-head p{margin:0;color:var(--muted);font-size:12px}.cards{display:grid;grid-template-columns:repeat(4,1fr);gap:11px}.demo-card{display:flex;flex-direction:column;min-height:205px;padding:17px;border:1px solid var(--line);border-radius:16px;text-decoration:none;background:linear-gradient(145deg,rgba(21,31,46,.9),rgba(11,16,25,.94));transition:.18s}.demo-card:hover{transform:translateY(-3px);border-color:rgba(104,180,255,.38)}.demo-card small{color:var(--cyan);font:800 10px/1 ui-monospace,monospace}.demo-card h3{margin:15px 0 7px;font-size:17px}.demo-card p{margin:0;color:var(--muted);font-size:12px}.demo-card span{margin-top:auto;padding-top:15px;color:var(--blue);font-size:11px}.notice{margin-top:24px;padding:17px;border-left:3px solid var(--amber);color:#bcc8d8;background:rgba(255,198,107,.055);font-size:12px}@media(max-width:980px){.cards{grid-template-columns:repeat(2,1fr)}.summary{grid-template-columns:repeat(2,1fr)}}@media(max-width:560px){.cards,.summary{grid-template-columns:1fr}.index-hero{padding-top:56px}.catalog-head{align-items:flex-start;flex-direction:column}}
`;

function navFor(index) {
  const previous = demos[index - 1] || demos[demos.length - 1];
  const next = demos[index + 1] || demos[0];
  return `<div class="pager shell"><a href="${previous.file}">← 上一个：${previous.label}</a><a href="${next.file}">下一个：${next.label} →</a></div>`;
}

function renderDemo(demo, index) {
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><meta name="description" content="Polaris Figma 案例：${demo.title}"><title>${demo.title} · Polaris Figma 案例</title><style>${commonCSS}</style></head>
<body data-demo-id="${demo.id}"><header class="topbar"><nav class="nav shell"><a class="brand" href="index.html"><span class="mark">P</span><b>Polaris 案例包</b></a><a class="back" href="index.html">全部 16 个案例 ↑</a></nav></header>
<main><section class="hero shell"><span class="eyebrow">${demo.id.toUpperCase()} · ${demo.role} · ${demo.label}</span><h1>${demo.title}</h1><p>${demo.intro}</p></section>
<section class="demo-layout shell"><aside class="side"><h2>案例场景</h2><p>${demo.goal}</p><h2>操作步骤</h2><ol>${demo.steps.map(step => `<li>${step}</li>`).join('')}</ol></aside><div class="stage"><div class="stage-head"><span>INTERACTIVE MINI CASE</span><span class="role-pill">可点击操作</span></div><div class="stage-body">${demo.body}</div><div class="status" id="demo-status" aria-live="polite">等待你的操作。</div></div><aside class="side"><h2>对应产品要求</h2><ul>${demo.learn.map(item => `<li>${item}</li>`).join('')}</ul></aside></section>${navFor(index)}</main>
<script>(function(){'use strict';var $=function(s){return document.querySelector(s)};var $$=function(s){return Array.from(document.querySelectorAll(s))};var status=function(message){$('#demo-status').textContent=message};${demo.script}})();</script></body></html>`;
}

function renderIndex() {
  const group = role => demos.filter(d => d.role === role).map(d => `<a class="demo-card" href="${d.file}"><small>${d.id.toUpperCase()} · ${d.label}</small><h3>${d.title}</h3><p>${d.intro}</p><span>打开案例 →</span></a>`).join('');
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><meta name="description" content="Polaris Designer 16 个前端与交互工程工作流案例"><title>Polaris Figma 可操作案例包</title><style>${indexCSS}</style></head><body><header class="topbar"><nav class="nav shell"><a class="brand" href="index.html"><span class="mark">P</span><b>Polaris Figma 案例包</b></a><a class="back" href="../Polaris-Figma产品方案-V2.html">返回 V2 调研报告</a></nav></header><main><section class="index-hero shell"><span class="eyebrow">OPENABLE MINI CASES · 2026</span><h1>16 个可操作案例，<br><span class="gradient">把工程工作流真的点一遍</span></h1><p>每个案例都是独立 HTML：说明一个真实场景，只演示一个核心任务，并把操作结果映射回 Polaris 的产品要求。</p><div class="summary"><div><b>8</b><span>前端工程师案例</span></div><div><b>8</b><span>交互工程师案例</span></div><div><b>0</b><span>外部脚本与资源</span></div><div><b>1</b><span>总目录统一入口</span></div></div></section><section class="catalog shell"><div class="catalog-head"><div><span class="eyebrow">FRONT-END</span><h2>前端工程师案例</h2></div><p>从找稿、检查到设计上下文。</p></div><div class="cards">${group('前端工程师')}</div><div class="catalog-head"><div><span class="eyebrow">INTERACTION</span><h2>交互工程师案例</h2></div><p>从用户流、状态到测试与动效。</p></div><div class="cards">${group('交互工程师')}</div><div class="notice"><b>使用方式：</b>直接双击任意 HTML 即可离线打开。所有状态都在浏览器内模拟，不上传文件、不联网，也不代表已经实现完整 Figma 编辑器。</div></section></main></body></html>`;
}

writeFileSync(join(outputDir, 'index.html'), renderIndex(), 'utf8');
for (const [index, demo] of demos.entries()) {
  writeFileSync(join(outputDir, demo.file), renderDemo(demo, index), 'utf8');
}
console.log(`Generated ${demos.length} demos in ${outputDir}`);
