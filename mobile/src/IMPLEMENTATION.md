# Polaris 移动界面重写

实现依据：`D:\polaris\codex-ui-research\mobile-ui-replica-plan.html`。只编辑 `mobile/src/` 与 `mobile/index.html`，未引入依赖，未引用或修改 `legacy/`。未修改 Android 壳、package.json、Vite 配置或后端。

## 文件结构

```text
src/
  main.ts / App.vue                 应用入口、账号生命周期、三 Tab + 返回栈
  styles/tokens.css / base.css      设计 Token、系统深浅色、安全区、基础组件与 Markdown 样式
  core/
    account.ts / connect.ts         已有账号与电脑连接层
    net.ts / tunnel.ts / md.ts      已有传输、隧道、Markdown 层
    recorder.ts / viewport.ts       从旧版迁入的 WAV 录音与原生键盘适配
    update.ts                      从旧版迁入的更新检查
  features/
    computers.ts                   设备目录、串行连接与取消
    chat.ts / convs.ts              会话状态、事件归并、主机历史与本地缓存
    pickers.ts                     模型与技能协议
    navigation.ts / feedback.ts    返回栈、浮层返回处理、提示
    artifacts.ts / markdown.ts     预览状态、文件分类、安全 Markdown 输出
  screens/                         见页面映射
  components/
    AppShell.vue / BottomTabs.vue / BottomSheet.vue / Ico.vue / Toast.vue
    DeviceCard.vue / DevicePickerSheet.vue / ConnectionBanner.vue
    ModelSheet.vue / SkillSheet.vue / PreviewOverlay.vue
    chat/ChatComposer.vue / MessageBubble.vue / MarkdownBody.vue / ReasoningSummary.vue
    task/TaskTimelineCard.vue / ApprovalCard.vue
    artifact/ArtifactCard.vue
  verification/                    无需后端的协议与组件验证脚本
```

## 页面映射

| 页面 | 文件 |
| --- | --- |
| 邮箱验证码登录 | `screens/LoginScreen.vue` |
| 我的电脑 | `screens/ComputersScreen.vue` |
| 连接进度、电脑端允许、失败重试 | `screens/ConnectionScreen.vue` |
| 电脑详情 | `screens/DeviceDetailScreen.vue` |
| 任务、历史会话、新建会话、选择项目 | `screens/TasksScreen.vue` |
| 全屏对话与执行步骤 | `screens/ChatScreen.vue` |
| 全屏产物预览 | `components/PreviewOverlay.vue` |
| 远程画面占位 | `screens/RemoteScreen.vue` |
| 我的、更新、退出登录 | `screens/MeScreen.vue` |
| 设备与授权台账 | `screens/DevicesScreen.vue` |

我的电脑支持手动/下拉刷新与前台 30 秒刷新。手机心跳为登录后及前台 60 秒；重新进入前台刷新目录并发心跳。登录后默认停留我的电脑；恢复上次连接不会自动跳进对话。安卓返回依次处理预览/面板、软键盘、二级页面、主 Tab；首页双击返回退出。

## 与原协议的连接

- 账号完全调用现有 `sendCode/loginWithCode/listComputers/listDevices/heartbeat/renameDevice/removeDevice/signOut`。验证码 60 秒倒计时；6 位数字输入。连接调用 `connectTo`，原样显示 `phaseMessage`，`approval` 状态引导用户在电脑上允许。没有地址、连接码或旧账号密码入口。
- 会话列表使用 `conv_list_projects` → 各项目的 `conv_list_conversations({ projectId })`；历史使用 `conv_get_messages({ conversationId })`。选定项目的新会话先 `conv_create_conversation({ projectId })`，不把创建失败的指定项目任务悄悄发到默认目录。
- 上传仍为 `upload` → `chat_attach_files({ conversationId, paths })` → `chat_send({ args: { prompt, conversationId, permissionMode: 'auto_current', workMode?, providerId?, skillIds? } })`。保留唯一的双层 `args` 和旧权限模式，不添加服务端不认识的参数。
- 订阅 `chat:stream`，仅消费已有 `delta/tool/artifact/error/done` 事件。文本每 40 ms 合并；按电脑和会话归属；重复产物路径去重。无 conversationId 的旧事件只在能确定唯一执行时归并。
- 点击停止才发送 `chat_cancel({ reqId })`。发送请求还未返回 reqId 时先记录停止意图，返回后补发取消。页面切换、切电脑和退出登录只释放订阅，不取消电脑任务。停止失败保留错误和运行状态。
- 会话存储保留 `polaris.m.convidx.<hostId>` / `polaris.m.conv.<hostId>.<conversationId>`、50 条会话 / 300 条消息上限和 800 ms 合并落盘。当旧 `polaris.m.hosts` 中有精确匹配的 NodeId 时复用旧随机 hostId 对应的缓存，不复制旧连接凭据。无 NodeId 的旧地址型记录不能自动对应，主机在线历史仍可读取。
- 模型：`provider_list` 的 `providers/currentId`，只保留脱敏显示字段；自动档不发 providerId。技能：`list_skills`，过滤 `installed === false`，多选下发 skillIds。切电脑清空选择和在途结果。
- 语音沿用 PCM → 16 kHz 单声道 WAV，最长 45 秒；`voice_transcribe_audio({ audio: base64, format: 'wav' })`，接受 text/raw。按住录音、上滑取消；转写后填入草稿供确认，不自动发送。切后台/离页释放麦克风；修复权限弹窗期间取消的录音资源竞态。
- 图片、视频、音频沿用 `fileUrl`；视频 controls/preload=metadata 支持服务端 Range 和拖进度。HTML/SVG 通过 `fileFetch` 读取后交给无同源权限的 sandbox srcdoc。文本读取上限 512 KB，HTML 上限 4 MB；关闭预览取消读取。图片支持双指缩放、拖动、双击及缩放按钮。
- 保留原 `renderMd` 的路径识别与缓存；在新显示层增加标签/属性白名单、外链协议检查和文件链接代理。HTML 预览额外限制网络、表单和导航能力，允许内联样式/脚本及内嵌数据资源；依赖外部脚本/资源的网页可能无法完整显示，可在浏览器打开。
- 更新检查完整复用旧 `update.ts`，按 versionCode 比较、逐端点查询、下载链接交给系统浏览器。退出按 `disconnect(true)` → `forgetAllSessions()` → `signOut()` 清理连接与账号。
- 本轮没有需要调用 collab 项目/协作任务 REST 的页面，因此没有另建未使用的 collab API 包装。任务 Tab 使用指定的 convs/chat 协议。

## 已有核心层的兼容改动

`account.ts`、`tunnel.ts`、`md.ts` 未修改。

1. `net.ts`：`fileFetch(path, signal?)` 新增可选 AbortSignal，原调用方式不变；保留 AbortError。WebSocket 回调绑定各自实例，丢弃旧连接迟到的 close/error/message，重置时广播断开，避免切换电脑后旧回调关闭新连接。所有 HTTP 路径、鉴权和参数不变。
2. `connect.ts`：在隧道探活、缓存会话验证、断言登录等 await 返回后补充已有 attempt 代数检查，避免用户取消后旧响应重新设置 auth/approval 或保存会话。所有导出 API、状态和业务流程保持兼容。

## 边界与占位

- **任务审批**：旧聊天协议没有 approval 事件或允许/拒绝命令。`ApprovalCard.vue` 提供未支持、待处理、提交中、通过、拒绝、过期、另一端处理及错误状态；默认禁止提交，不在真实对话中伪造审批。电脑连接许可已真实接入，与任务审批独立。
- **执行步骤**：只能显示实际收到的工具调用与详情。旧事件不提供计划、工具完成回执、耗时或成功标志，不虚构步骤总进度和成功率。
- **思考过程**：只折叠主机显式提供的 reasoning 字段或 `<think>…</think>` 文本；没有独立的 reasoning 事件，不从正文推测思考。
- **断线恢复**：WebSocket 自动重连后刷新列表/历史，用版本检查防止旧快照覆盖新输出。旧协议没有 seq/replay/run-status，无法保证断线期间的所有流片段恢复；运行显示“状态待确认”，禁止自动重发，允许在电脑确认后继续。
- **远程画面**：详情和对话均有入口，明确显示“即将推出”；未接视频流、键鼠控制或伪造画面。
- **文件格式**：PDF/Office 等沿用浏览器打开兜底，没有新增 PDF/Office 渲染器、稳定分享链接或媒体代理。HTML 的相对外部资源不自动携带账号凭据。
- 仍需真实安卓设备验收：iroh 打洞/中继、首次电脑批准、系统录音授权、原生安全区/键盘、后台恢复与真实视频 Range。未修改原生工程。

## 验证记录

- `npx vue-tsc --noEmit`：通过。
- `node src/verification/protocol.test.cjs`：通过；验证发送契约、项目绑定、附件顺序、切会话继续流、停止竞态、断线状态、迟到快照、跨电脑隔离及旧缓存匹配。
- `node src/verification/transport.test.cjs`：通过；验证旧 WS 回调隔离、请求封装、文件鉴权、可选取消信号和媒体 URL。
- `node src/verification/connection.test.cjs`：通过；验证用户取消后探活/允许/待批准响应不能恢复连接或保存凭据。
- `node src/verification/components.test.cjs`：通过；28 个 SFC 模板和样式编译，SSR 验证邮箱登录、电脑空态/在线/离线/当前连接、后端错误和审批占位。
- `npx vite build`：**未通过，环境阻塞**。Windows 受限环境在 Vite 加载配置时启动 esbuild 报 `spawn EPERM`。`--configLoader native` 可以读取配置，但 Vite 的 Windows 路径解析子进程仍报相同错误。未修改依赖或工程配置来规避限制。
- `npx vite --port 1431 --strictPort --configLoader native` 能启动服务，但模块编译同样被子进程权限阻塞。Playwright 启动驱动时创建 Windows 通信管道报 `WinError 5: 拒绝访问`；本轮**没有成功完成浏览器截图或实机视觉验收**，SSR 结果不等同于截图。

构建及截图需在允许运行 Vite/esbuild/浏览器子进程的环境复验。
