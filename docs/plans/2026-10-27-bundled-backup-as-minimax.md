# 内置备用线路并入 MiniMax（2026-10-27）

## 用户要求
1. 备用通道（llmwiki 网关 Grok）的 key **不能明文**出现在安装包/镜像二进制里。
2. 不再作为单独的「Grok（备用）」供应商出现；它是内置 MiniMax 福利额度的**备用线路**，对用户只显示 MiniMax。

不做：不加任何让模型自称 MiniMax 的提示词（只改界面标签与路由，不让模型说假话）。

## 现状（commit f51411f）
- `src-tauri/crates/polaris-kernel/src/provider/store/bundled.rs`：`option_env!` 明文嵌入 `POLARIS_BUNDLED_MINIMAX_KEY` / `POLARIS_BUNDLED_FALLBACK_KEY`；`seed_fallback` 往 store 里种一个可见条目 `llmwiki-grok`，名字「Grok（备用）」。
- `store/failover.rs`：5 分钟内同一供应商第 3 次失败 → `provider_switch` 到下一个有 key 的条目并 toast。
- `chat/backend/pi/process.rs:28-31`：把两个 key 通过 env 交给 agentd；`agentd/src/main.ts:12-20` 读后删 env，`FileCredentials` 用 bundled 兜底（用户自存 key 优先）。
- `polaris-kernel/build.rs` 已有生成 `gift_key.rs`（OBF/PAD XOR 模式，`provider/store/gifts.rs` 解码）可参考。

## 改动
### M1 编译期混淆
- build.rs 读取 `POLARIS_BUNDLED_MINIMAX_KEY`、`POLARIS_BUNDLED_FALLBACK_KEY`，以及可选 `POLARIS_BUNDLED_FALLBACK_BASE_URL`（默认 `https://api.llmwiki.cloud`）、`POLARIS_BUNDLED_FALLBACK_MODEL`（默认 `grok-4.7-latest`）；每次构建生成随机 pad，XOR 后写入 OUT_DIR 生成文件（字节数组）。加 `cargo:rerun-if-env-changed`。
- 运行时 `OnceLock` 解码一次。删掉所有 `option_env!` 读 key 的地方。备用线路的 base URL / 模型 id 也走混淆，二进制里不出现 `grok`、`llmwiki`、key 片段。
- 默认值放 build.rs 常量处一处定义，不散落。

### M2 只留一个可见 MiniMax 条目
- 只要任一内置 key 存在就种 MiniMax 条目（名字 MiniMax、备注「内置」、模型 MiniMax-M3），没选过供应商时默认它。
- 删除 `seed_fallback` / `mark_fallback` 及可见的 `llmwiki-grok` 条目。迁移：已落盘的内置 `llmwiki-grok` 条目移除；若 `current_id` 是它 → 改回 `minimax`。
- 内部 id 改成中性名（例如 `minimax-line2`），`pi_translate::credential_id/polaris_id` 双向映射回 `minimax`，保证故障归因、额度提示、用量统计都记在 MiniMax 上。

### M3 线路切换（替代原来的供应商切换）
- `bundled.rs` 维护「备用线路是否生效」：仅当 MiniMax 条目用的是内置凭据（用户没存自己的 key）且备用 key 存在时考虑；主 key 不存在 → 恒走备用；主线路按现有滑窗阈值（5 分钟 3 次）失败 → 切到备用，**不调用 provider_switch、不发提到 Grok 的 toast**（只打日志）。
- 过 `backup_retry_secs` 后重新尝试主线路；该值放 `provider/pi-default.json`（配置，不写死），默认 1800。
- 备用线路自身也连续失败 → 走原来的供应商故障转移逻辑（切到用户其他有 key 的供应商）。
- 用户给 MiniMax 填了自己的 key → 完全不碰备用线路。
- `pi_translate::translate`：MiniMax 条目在备用生效时输出 Pi provider id = 中性内部 id、baseUrl = 备用、api = anthropic-messages、`models=[{id:<备用模型>, name:"MiniMax-M3"}]`。确认每轮/每次会话真的用到最新翻译结果（查 `chat/backend/pi/mod.rs:71` 附近）；不生效就补刷新。
- agentd：bundled 列表第二项 id 改为中性内部 id；env 变量名保持不变以免改 CI。

### M4 界面与文案
- 全仓库检查用户可见处（供应商列表/坞、模型选择、聊天头、用量页、错误提示 humanizeError、故障转移 toast、doctor 输出、手机端）不出现 Grok / llmwiki / 内部 id；显示 MiniMax / MiniMax-M3。
- CI 工作流里的警告文案改成「备用线路」中性措辞（secret 名 `XAI_API_KEY` 不变）。
- 更新 `docs/feature-tree.md`；`.env.server.example` 注释同步。

## 约束
- 每个文件 ≤500 行、每行 ≤500 字符；配置不写死。
- 不 git commit / push、不部署、不删除用户数据、不跑 docker system prune。D 盘只剩约 14G，注意构建产物。
- key 只从 `/tmp/claude-1000/-home-mi/9b233f87-dea1-4cb4-9d64-2d880cef23e5/scratchpad/backup.key` 读进 env，不打印、不写进仓库或日志、不写进 Codex brief 正文。

## 验收
1. `cargo test -p polaris-kernel`（以及原来通过的 Rust 编译：桌面、server 带/不带 P2P）、`agentd` 测试、前端 typecheck + 测试全部通过（已知环境性失败照旧列出）。
2. 新单测：迁移移除 `llmwiki-grok` 并修正 current_id；主 key 缺失时 translate 输出备用线路但 name 为 MiniMax-M3；阈值触发切线路且不改 current_id；`backup_retry_secs` 到期回主线路；用户自有 key 时不走备用；polaris_id 映射。
3. 混淆：带两个 key 构建出的二进制，`strings` 里搜不到 key 的任意 16 字符片段，也搜不到 `grok-4.7`、`api.llmwiki`。
4. 真实端到端：只给备用 key 构建/运行，经 agentd → Pi SDK → 网关，一次纯文本 + 一次工具调用成功，输出和日志里无 key；界面/接口返回的供应商名为 MiniMax。
