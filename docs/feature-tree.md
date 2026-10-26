# 功能树

北极星保持现有 Cargo workspace。引擎之间只向下依赖，壳层 `wiring.rs` 是唯一装配点。这次不把成熟仓库改成示例里的 `modules/copy` 目录。

本次完成的是部署配置模块。其余超过 500 行的历史文件列在文末，没有随这次改动拆开。工作区里尚未提交的文件中心、对话和 Vite 测试范围也没有改。

## 部署配置

| 字段 | 内容 |
| --- | --- |
| 职责 | 解析账号中心、镜像、服务端口、桌面主机扫描段、设备网端口起点和更新清单地址。不负责登录、对话或检索。 |
| 入口 | `src-tauri/crates/polaris-runtime/src/deploy.rs` |
| 契约 | `account_authority_url`、`image_ref`、`server_port`、`host_port_scan`、`mesh_port_base`。入参为空时用文档化默认值；入参非法时返回错误。 |
| 依赖 | 无业务板块依赖。壳层 `mesh`、`hosting`、`server`、`apihub`、`lib::hosting_port` 调用它。桌面手工隧道端口由 `src/config/deploy.ts` 读取同一份 JSON。手机更新端点由 `mobile/src/lib/update.ts` 读取同一份 JSON。 |
| 可变项 | 见下方环境变量。两档样例在 `config/deploy.example.env`。 |
| 验证 | `cargo test -p polaris-runtime deploy`；`npx vitest run src/config/deploy.test.ts`。覆盖文档化默认档、自建档，以及非法端口、非法地址、扫描段不完整、设备网端口与手工端口贴得太近。 |
| 迁移 | 带走 `config/deploy.json`、`config/deploy.example.env`、`polaris-runtime` 的 `deploy.rs` 和上述测试。宿主自己决定何时调用解析函数。Docker 的前端阶段和 Rust 阶段都要复制这份 JSON。 |
| 审查 | `docs/reviews/deploy-module-round-1/`、`docs/reviews/deploy-module-round-2/`、`docs/reviews/deploy-module-disposition.md` |

默认值都在 `config/deploy.json`。环境变量只覆盖进程真正会读的项：

| 变量 | 缺省 | 调用方 |
| --- | --- | --- |
| `POLARIS_ACCOUNT_AUTHORITY_URL` | JSON `accountAuthorityUrl` | 设备网入网。明文 HTTP 仍要界面显式确认，配置本身不等于登录成功。 |
| `POLARIS_IMAGE_REPO` / `POLARIS_TAG` | JSON `imageRepo` / `imageTag` | 容器更新。compose 把宿主机的 `POLARIS_IMAGE_TAG` 映射成容器内的 `POLARIS_TAG`。 |
| `POLARIS_PORT` | JSON `serverPort`（8080） | `polaris-server` 监听口；compose 同时用于发布口和健康检查。 |
| `POLARIS_HOST_PORT_START` 与 `POLARIS_HOST_PORT_END` | 8484–8494，两端都含 | 桌面内嵌主机。只填一个会报错。扫描跨度最多 32。 |
| `POLARIS_MESH_PORT_BASE` | 18800 | 设备网本地隧道。必须与手工隧道起点隔开至少 64 个端口。 |

手工隧道起点 `manualTunnelPortBase` 由桌面界面分配，只放在 JSON 里，不另设一个进程环境变量，避免界面和引擎各看各的。

桌面更新插件只读 `src-tauri/tauri.conf.json`。测试锁定它的 `plugins.updater.endpoints` 和 `build.devUrl` 与 JSON 一致。Vite 开发端口仍写在 `vite.config.ts`，同一测试锁定为 JSON 的 `devServerPort`。

Watchtower sidecar 自己的 `8080`、60 秒设备网心跳、隧道缓冲，仍是协议或第三方服务常量，不进这张表。

## 成品画布

| 字段 | 内容 |
| --- | --- |
| 职责 | 编辑已生成的网页或幻灯片。超时、历史步数、缩放上下限、选中色、高亮色和 Figma 地址由档案决定。不负责对话、检索或部署端口。 |
| 入口 | `src/components/artifact/canvasConfig.ts` |
| 契约 | `resolveCanvasConfig(input)` 返回一份冻结配置。`id` 缺省为 `polaris`。显式传入的非法数字、颜色或地址会抛错。`overlayCss`、`stepZoom`、`scaleZoom`、`fitScaleFor`、`appendHistory`、`clampFontPx`、`clampBoxPx` 都吃这份配置。 |
| 依赖 | 只读 `canvas.profiles.json`。编辑器、检查器、气泡栏、Figma 对话框和 `shared.ts` 的选中框使用默认档案。 |
| 可变项 | `polaris` 与 `ink` 两档，见 `src/components/artifact/canvas.profiles.json`。调用时可以只覆盖其中一个字段。 |
| 验证 | `npx vitest run src/components/artifact/canvasConfig.test.ts` |
| 迁移 | 带走 `canvasConfig.ts`、`canvas.profiles.json` 和对应测试。宿主把 `defaultCanvas` 交给自己的画布视图；幻灯片坐标系仍是 JSON 里的 `stageWidth` / `stageHeight`。 |
| 审查 | `docs/reviews/canvas-module-round-1/`、`docs/reviews/canvas-module-round-2/`、`docs/reviews/canvas-module-disposition.md` |

`ArtifactEditor.vue` 仍超过 500 行。这次只把配置和历史压栈、缩放、适应缩放抽出去，其余交互留在原文件。`src/components/artifact/` 下这次新增和原有的单文件都不超过 500 行。

## 引擎与壳

依赖只向下。同层引擎不互相引用。内核通过 `chat::bridges` 接收检索和专家团实现，未注入时降级。

| 模块 | 目录 / 入口 | 职责 |
| --- | --- | --- |
| polaris-runtime | `src-tauri/crates/polaris-runtime` | 路径、子进程超时、HTTP、部署配置、双壳事件 host。不认识业务板块。 |
| polaris-core | `src-tauri/crates/polaris-core` | 跨板块 trait。 |
| polaris-protocol | `src-tauri/crates/polaris-protocol` | invoke 信封和参数记账。 |
| polaris-kernel | `src-tauri/crates/polaris-kernel` | 对话、供应商、医生、技能、集成、会话存储。 |
| polaris-fable | `src-tauri/crates/polaris-fable` | 检索枢纽、文件中心、知识库、回声层。 |
| polaris-forge | `src-tauri/crates/polaris-forge` | PPT、截图、视频、TTS、Figma。 |
| forge-codec | `src-tauri/crates/forge-codec` | 音视频编解码。默认不编进主壳。 |
| polaris-wiki | `src-tauri/crates/polaris-wiki` | llmwiki 构建。可以依赖 fable 和 kernel。 |
| polaris-collab | `src-tauri/crates/polaris-collab` | 账号、任务、隧道、中继。 |
| polaris-sandbox | `src-tauri/crates/polaris-sandbox` | Docker 沙箱。经 `KbLocator` 拿知识库路径。 |
| polaris-app | `src-tauri/src` | 桌面壳与 server 壳、`wiring.rs`、命令分发。 |
| polaris-cli | `src-tauri/crates/polaris-cli` | `polaris-forge` 与 `polaris-server` 入口。 |
| 桌面界面 | `src/` | Vue 壳。部署常量从 `src/config/deploy.ts` 进入。 |
| 手机壳 | `mobile/` | Capacitor 壳。更新端点从 `config/deploy.json` 进入。 |

公开命令仍有两处注册：桌面 `src-tauri/src/lib.rs` 的 `generate_handler!`，以及 server / 手机数据面 `src-tauri/src/apihub.rs` 的分发。这次没有合并这两张表。

## 验证命令

```text
cargo test -p polaris-runtime deploy
npx vitest run src/config/deploy.test.ts
cargo check -p polaris-app
cargo check -p polaris-app --no-default-features --features server
```

`cargo test -p polaris-runtime` 不读取当前进程里的部署变量，两档输入都由测试参数传入。

## 历史超长文件

下面这些自有源文件超过 500 物理行。这次只把部署配置从其中抽走，文件本身没有按职责拆完。生成物、`target/`、`node_modules/` 不在此列。仓库自带的技能模板脚本也算在里面。

| 行数 | 路径 |
| ---: | --- |
| 4822 | `src-tauri/crates/polaris-collab/src/collab/http.rs` |
| 3483 | `src-tauri/src/apihub.rs` |
| 2770 | `src/tauri.ts` |
| 2757 | `src/features/interconnect/InterconnectView.vue` |
| 2556 | `src/components/chat/ChatComposer.vue` |
| 2423 | `src-tauri/crates/polaris-forge/src/forge/pptx_native.rs` |
| 2292 | `src-tauri/crates/polaris-kernel/src/provider/store.rs` |
| 2269 | `src-tauri/crates/polaris-kernel/src/integrations/codex_proxy.rs` |
| 2257 | `src-tauri/src/fsmount.rs` |
| 2080 | `src-tauri/crates/polaris-kernel/src/chat/pipeline.rs` |
| 2003 | `src/components/WikiBrowse.vue` |
| 1948 | `src-tauri/src/expert/expert_groups.rs` |
| 1878 | `src/components/ArtifactEditor.vue` |
| 1871 | `src-tauri/src/templates/skills/wechat-md-typesetter/scripts/wechat_yiban.py` |
| 1767 | `src/components/RightDrawer.vue` |
| 1630 | `src-tauri/src/mesh.rs` |
| 1627 | `src/components/VideoCourseStudio.vue` |
| 1557 | `src/components/SenseApi.vue` |
| 1540 | `src/components/MediaOps.vue` |
| 1534 | `src-tauri/crates/polaris-collab/src/collab/auth.rs` |
| 1490 | `src-tauri/crates/polaris-collab/src/collab/authority.rs` |
| 1447 | `src-tauri/src/beam.rs` |
| 1410 | `src/components/ProviderDock.vue` |
| 1349 | `src/components/Sidebar.vue` |
| 1334 | `src-tauri/src/appproxy.rs` |
| 1292 | `src/components/OnboardingWizard.vue` |
| 1278 | `src-tauri/crates/polaris-kernel/src/chat/prompt.rs` |
| 1270 | `src-tauri/crates/polaris-kernel/src/doctor/verify.rs` |
| 1235 | `src/components/FileCenter.vue` |
| 1208 | `src-tauri/crates/polaris-fable/src/fable/inventory/scan.rs` |
| 1170 | `src-tauri/crates/polaris-kernel/src/chat/session_pool.rs` |
| 1155 | `src-tauri/crates/polaris-kernel/src/integrations/feishu.rs` |
| 1144 | `src-tauri/crates/polaris-collab/src/collab/tunnel.rs` |
| 1143 | `src/components/EnvDoctor.vue` |
| 1142 | `src-tauri/crates/polaris-forge/src/forge/pptx.rs` |
| 1136 | `src/features/collab/TaskBoard.vue` |
| 1118 | `src-tauri/crates/polaris-kernel/src/doctor/install.rs` |
| 1100 | `src-tauri/src/expert.rs` |
| 1098 | `src/features/collab/CollabView.vue` |
| 1095 | `src/features/collab/api.ts` |
| 1077 | `src/components/chat/TurnItem.vue` |
| 1076 | `src-tauri/crates/polaris-fable/src/fable/echo.rs` |
| 1058 | `src-tauri/crates/polaris-fable/src/fable/scan.rs` |
| 1037 | `src-tauri/crates/polaris-fable/src/fable/files/llm.rs` |
| 1033 | `src-tauri/crates/polaris-fable/src/fable/mod.rs` |
| 1019 | `src-tauri/src/voice/mod.rs` |
| 1005 | `src-tauri/crates/polaris-fable/src/fable/sense.rs` |
| 990 | `src-tauri/crates/polaris-kernel/src/conv.rs` |
| 959 | `src/components/NasManager.vue` |
| 956 | `src/components/SkillCenter.vue` |
| 940 | `src/components/VoiceSettings.vue` |
| 938 | `src/components/KnowledgeGraph.vue` |
| 924 | `src/features/collab/stores/collab.ts` |
| 918 | `src/lib/slidesSpec.ts` |
| 918 | `src-tauri/crates/polaris-fable/src/fable/files/tests.rs` |
| 906 | `src-tauri/crates/polaris-fable/src/fable/index/build.rs` |
| 902 | `src/components/DeckStudio.vue` |
| 889 | `src-tauri/crates/polaris-collab/src/collab/identity.rs` |
| 877 | `src-tauri/crates/polaris-fable/src/fable/inventory/tests.rs` |
| 844 | `src/components/AddProviderModal.vue` |
| 844 | `src-tauri/crates/polaris-collab/src/collab/checks.rs` |
| 841 | `src/components/McpConfigModal.vue` |
| 802 | `src-tauri/crates/polaris-fable/src/fable/files/cluster.rs` |
| 783 | `src/components/ClaudeMdPanel.vue` |
| 749 | `src-tauri/src/project.rs` |
| 749 | `src-tauri/crates/polaris-collab/src/collab/mergectl.rs` |
| 745 | `src-tauri/crates/polaris-collab/src/collab/db.rs` |
| 723 | `src-tauri/crates/polaris-kernel/src/chat/artifacts.rs` |
| 706 | `src-tauri/crates/polaris-kernel/src/doctor/probe.rs` |
| 704 | `src-tauri/crates/polaris-fable/src/fable/files/overview.rs` |
| 703 | `src-tauri/crates/polaris-collab/src/collab/fsface.rs` |
| 694 | `src-tauri/crates/polaris-fable/src/fable/ontology.rs` |
| 691 | `src-tauri/crates/polaris-forge/src/forge/mod.rs` |
| 687 | `src/components/FeishuSettings.vue` |
| 685 | `src-tauri/crates/polaris-fable/src/kb/enrich.rs` |
| 684 | `src-tauri/crates/polaris-collab/src/collab/grants.rs` |
| 675 | `src/components/filecenter/FolderPickerModal.vue` |
| 670 | `src/stores/chat.ts` |
| 664 | `src-tauri/crates/polaris-collab/src/collab/gitea.rs` |
| 660 | `src/components/UsageBoard.vue` |
| 658 | `src/components/Automation.vue` |
| 654 | `src-tauri/src/lib.rs` |
| 640 | `src-tauri/crates/polaris-kernel/src/integrations/nas.rs` |
| 632 | `src-tauri/crates/polaris-fable/src/fable/sched.rs` |
| 624 | `src/components/ChatPanel.vue` |
| 612 | `src-tauri/src/server.rs` |
| 607 | `src-tauri/src/hosting.rs` |
| 601 | `src/stores/automation.ts` |
| 601 | `src-tauri/crates/polaris-collab/src/collab/workset.rs` |
| 599 | `src-tauri/src/palette.rs` |
| 596 | `src-tauri/src/updater.rs` |
| 595 | `src/components/WebStudio.vue` |
| 585 | `src/components/WorkflowPackModal.vue` |
| 585 | `src/App.vue` |
| 584 | `src/components/AutomationModal.vue` |
| 578 | `src-tauri/src/exec.rs` |
| 573 | `src/style.css` |
| 562 | `src-tauri/crates/polaris-kernel/src/provider/usage.rs` |
| 560 | `src-tauri/src/templates/skills/wechat-tasks/scripts/wx_mac.py` |
| 558 | `src-tauri/crates/polaris-fable/src/fable/files/profile.rs` |
| 556 | `src/components/Settings.vue` |
| 544 | `src-tauri/crates/polaris-collab/src/collab/gateway.rs` |
| 534 | `src-tauri/crates/polaris-kernel/src/convert.rs` |
| 534 | `src-tauri/crates/polaris-fable/src/fable/index/ivf.rs` |
| 533 | `src-tauri/crates/polaris-collab/examples/email_login_probe.rs` |
| 532 | `src-tauri/crates/polaris-kernel/src/skills/intent.rs` |
| 530 | `src-tauri/crates/polaris-fable/src/kb/ingest.rs` |
| 528 | `src-tauri/crates/polaris-fable/src/fable/index/math.rs` |
| 524 | `src-tauri/crates/polaris-collab/src/collab/tasks.rs` |
| 520 | `src/stores/app.ts` |
| 517 | `src/features/sandbox/components/SandboxStatus.vue` |
| 515 | `src-tauri/crates/polaris-forge/src/forge/tts.rs` |
| 514 | `src/features/collab/CollabAdmin.vue` |
| 514 | `src-tauri/crates/polaris-kernel/src/provider/image_store.rs` |
| 514 | `src-tauri/crates/polaris-kernel/src/provider/claude_login.rs` |
| 511 | `src/features/collab/ProjectHome.vue` |
| 505 | `src/features/auth/AccountCenterModal.vue` |
| 501 | `src/components/UpdatePanel.vue` |

共 118 个文件。空行和注释计入。
