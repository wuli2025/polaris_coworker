# 新加坡部署：AI 网关与 iroh relay

部署日期：2026-10-06。主机：`ssh lighthouse-sg`，公网 IPv4 `43.156.236.227`，Ubuntu 24.04。

网关已经通过公网验证。中继已运行并通过服务器本机的认证、双向转发和 UDP 探测，但从本地访问公网 `8443/TCP` 超时、`7842/UDP` 无响应，需在腾讯云轻量服务器控制台确认放行后复测。SSH 无法修改云防火墙。

## 地址与接口

网关基址：**https://geo.43.156.236.227.sslip.io/polaris-ai**。

| 方法 | 路径（追加到基址） | 请求 / 返回 |
| --- | --- | --- |
| GET | `/v1/health` | 公开健康检查，仅返回服务、鉴权就绪状态与能力开关 |
| POST | `/v1/chat` | `{"input":"你好","stream":true}`；OpenAI Responses SSE 原样流式返回；`stream:false` 返回 JSON |
| POST | `/v1/images` | `{"prompt":"白色背景上的蓝色圆","size":"1024x1024"}`；返回 OpenAI images JSON，`data[].b64_json` 或 `data[].url` |
| POST | `/v1/speech` | `{"text":"你好，Polaris。"}`；返回 `audio/mpeg` 二进制 |

所有 POST 都要求 `Authorization: Bearer <账号中心签发的 PA1 assertion>` 与 `Content-Type: application/json`。这里不能使用桌面主机会话 token、meshKey 或模型 API key 代替断言。手机从现有账号登录/刷新流程取得短效断言；收到 401 时重新取得断言。

`chat` 接受 Responses 的 `input` 字符串/数组，以及 `instructions`、`stream`、`max_output_tokens`、`temperature`、`top_p`、`reasoning.effort`。默认流式，默认输出上限 1024 token，硬上限 4096。模型由服务端 `LLM_MODEL` 固定，`store:false`；不接受客户端覆盖模型、任意 tools、上游地址或 `previous_response_id`。多轮由客户端传入 input 历史。

图片固定 `gpt-image-1`、每次一张、`quality:low`，支持 `1024x1024`、`1536x1024`、`1024x1536`，prompt 上限 4000 字符。语音使用 `speech-02-turbo`、默认音色 `female-shaonv`，文本上限 2000 字符；可选 `voice_id` 与 `speed`（0.5–2），输出 MP3。无对应能力时返回明确的 503；上游拒绝则返回脱敏错误。

CORS 精确允许 `https://localhost`、`capacitor://localhost`、`http://localhost`；预检无需断言。其他 Origin 返回 403。原生客户端无 Origin 也必须携带有效断言。

Relay URL：**https://geo.43.156.236.227.sslip.io:8443**。URL 不加 `/relay` 路径，iroh 自行访问协议路径。证书是该域名已有的 Let's Encrypt 可信证书，访问时必须使用域名，不能改用裸 IP。

## 架构与资源隔离

```text
手机 WebView / App
  └─ HTTPS :443 /polaris-ai/*
       └─ 现有 migao-origin-tls (Caddy，host 网络)
            └─ 127.0.0.1:8788 → polaris-ai-gateway-1 (Node 22)
                 ├─ 账号中心 GET /api/account/pubkey，缓存并核对固定公钥
                 ├─ LLM_BASE_URL/v1/responses、/v1/images/generations
                 └─ https://api.minimaxi.com/v1/t2a_v2

iroh 客户端
  ├─ TCP :8443 / TLS / WebSocket → polaris-relay.service
  └─ UDP :7842 / QUIC 地址发现 → 同一 relay 进程
```

网关仓库目录：`cloud/ai-gateway/`；服务器源码：`/opt/polaris-ai/`；Compose project：`polaris-ai`。宿主机仅发布 `127.0.0.1:8788`，容器内监听 `0.0.0.0:8788`。零 npm 依赖，使用原生 http/fetch/crypto。容器以 `node` 用户运行，只读文件系统、去除 capabilities、禁止提权、256 MiB 内存、1 CPU，日志轮转。Docker 与 `restart:unless-stopped` 负责开机恢复。

中继使用官方 **iroh-relay 1.0.2** Linux musl 二进制与独立 `polaris-relay` 系统用户，systemd 开机自启，内存上限 384 MiB。HTTPS 直接在 relay 上终止 TLS，没有经过 Caddy，保留原生客户端 TLS exporter 认证。HTTP captive portal 仅绑定 `127.0.0.1:3340`；metrics 关闭。relay 使用默认公开接入策略；网关的 PA1 鉴权不适用于 relay。

桌面 `Cargo.lock` 是 iroh/iroh-relay 1.0.1，手机锁定 1.0.2。两者均使用 `iroh-relay-v2`，本次中继协商和数据转发已按该协议实测。没有使用原 compose 的 `latest`。

官方发布包：`https://github.com/n0-computer/iroh/releases/download/v1.0.2/iroh-relay-v1.0.2-x86_64-unknown-linux-musl.tar.gz`。

- 发布包 SHA-256：`3d6c37a66f8b21da620f9d83ce4682639aa2de9910bbf1e8e7981cf8478964ea`，已与 GitHub Release asset digest 核对。
- 安装后二进制 SHA-256：`a7b91d9f1c331dc1bebc9154ab6fa99963f242aea21020d4414e419bcb88b5a3`。
- 网关发布镜像：`polaris-ai-gateway:2026.10.06.1`（与运行的 `:1.0.0` 同一镜像），ID `sha256:81e6833f9985e4baca0cfd9755aafdbc97e5351dda46ad17ac079f1298aef13d`。

现有 Caddy 80/443、admin 127.0.0.1:2019 和 3001/8080/8088/8787/5186/5187 等原有服务均保留。Caddy 容器仍保持原运行时间，没有 restart。只为已有 geo 站点增加 `/polaris-ai/*` 的 `handle_path`，geo 的其他请求仍转向 8088，其他站点配置保留。

## 密钥、鉴权和限流

`/etc/polaris-ai/secrets.env` 为 `root:root 600`，父目录为 `700`，通过 Compose `env_file` 注入。内容包含 `LLM_BASE_URL`、`LLM_API_KEY`、`LLM_MODEL`、`LLM_WIRE_API`、`MINIMAX_API_KEY` 等。Compose 使用 `format:raw`，避免 `$` 被插值。不要把密钥写入命令参数、镜像或仓库，也不要打印解析后的 `docker compose config` / 容器环境。

非密钥运行配置在 `/etc/polaris-ai/config.env`，同样 `600`。已部署配置启用了 `IMAGES_MODE=generations` 和 `TTS_ENABLED=true`；仓库 `config.example.env` 默认关闭，避免新环境在未经探测时宣称可用。`MINIMAX_ANTHROPIC_BASE_URL` 只用于 MiniMax 文本兼容接口，TTS 固定调用其官方 `t2a_v2`。

本地临时密钥文件 `D:\polaris\codex-ui-research\deploy-secrets.env` 在部署验证后删除；上传过程中的服务器中转副本也已删除。长期密钥保留在上述服务器受限文件中。

验签与 `authority.rs` 对齐：`PA1.<无填充base64url(JSON)>.<无填充base64url(64字节签名)>`，Ed25519 签名覆盖 ASCII `PA1.<payload>`。公钥为 32 字节原始公钥，非 PEM。验证必要字段、签名、非空 uid、过期与未来签发时间；遵循源码 120 秒时钟偏差容忍，签发侧有效期为 300 秒。

公钥从 `http://43.139.209.127:8080/api/account/pubkey` 获取，每 5 分钟复核。当前固定公钥指纹 `9661c751c03d1ce9`。HTTP 返回公钥若与 pin 不同不会自动接受；正常已缓存公钥最多容忍 24 小时刷新失败，之后服务降级为 503。启动时必须成功复核才就绪。账号中心合法轮换时，先通过可信渠道核对公钥/指纹，再编辑配置中的 `AUTHORITY_PUBLIC_KEY` 并 recreate 网关。

限流为单实例内存计数：每 uid 每分钟 30 请求、同时 2 请求，全局同时 64 请求；超限 429 带 `Retry-After:60`。重启清空计数，多副本需要共享限流。请求体上限 256 KiB（含 chunked），拒绝压缩请求体，默认上游超时 120 秒。流式转发支持背压，客户端断开会取消上游。日志仅包含请求 ID、固定路由名、状态和耗时，不记录 uid、断言、密钥、query 或完整 prompt。

## 腾讯云控制台防火墙

| 入站端口 | 协议 | 用途 | 操作 |
| --- | --- | --- | --- |
| 8443 | TCP | iroh HTTPS / WebSocket relay | **新增/确认放行**，公网实测超时 |
| 7842 | UDP | iroh QUIC 地址发现 | **新增/确认放行**，公网实测无响应 |
| 443 | TCP | 现有 Caddy HTTPS，包括 AI 网关 | 保留，已可用 |
| 80 | TCP | 现有 Caddy HTTP 跳转 / ACME | 保留 |
| 443 | UDP | 现有 Caddy HTTP/3 | 保留原策略；不是本次 iroh 发现端口 |
| 22 | TCP | SSH 管理 | 保留已有来源限制 |

App 使用任意移动网络时，新 relay 端口需允许相应公网来源，通常 IPv4 `0.0.0.0/0`。不要开放 8788、3340、2019 或原来仅回环绑定的服务。服务器 UFW 当前 inactive，本次未改变主机或云防火墙规则。外部探测受本地网络和云防火墙影响，超时本身不能唯一定位是哪一级过滤。

## 桌面和手机接入

桌面/主机启动前设置：

```powershell
$env:POLARIS_RELAYS = 'https://geo.43.156.236.227.sslip.io:8443'
# 从当前环境启动 Polaris；服务器部署则将该变量写入其现有运行配置。
```

也可用具备 owner 权限的本地主机会话调用 `POST /api/collab/tunnel/relays`，JSON：

```json
{"relays":[{"url":"https://geo.43.156.236.227.sslip.io:8443"}]}
```

接口要求 `collab-net` 功能。它只更新进程内列表，不持久化，也不会改造已经建立的共享 Endpoint；最可靠的是设置环境变量后重启需要接入的客户端。空列表只有在没有 `POLARIS_RELAYS` 兜底时才恢复 n0 默认 relay。上述是用户后续接入操作，本次没有改动或重启现有 Polaris 主机。

手机 `mobile/native/polaris-tunnel/src/lib.rs` 的 `build_endpoint` 目前固定 `Endpoint::builder(presets::N0)`，没有读取 `POLARIS_RELAYS`，也没有 JNI relay 设置接口。仅改 WebView 网关地址或桌面环境变量不会自动配置手机原生 Endpoint。建议后续：

1. 给 Capacitor/JNI 的 `startClient` 增加 relay URL 列表参数，或增加持久化的 `setRelays` 接口。
2. Rust 引入 `RelayMode`、`RelayUrl`，在 `.bind()` 前解析并调用 `.relay_mode(RelayMode::custom(urls))`；空列表保留 `presets::N0`。
3. 修改配置后停止现有客户端、清理 `CLIENT_CONN`、重建 Endpoint。更新 Java/Kotlin/TypeScript 声明并重新构建原生库/APK。
4. 手机和桌面配置一致的可信 relay；按现有 n0 发现流程获知对端 Endpoint。App 的端到端真实隧道连接仍需在改造、云防火墙放行后验证。

现有桌面 `RelayUrl` 用法没有启用跳过证书验证，也忽略预留指纹字段；IP 自签证书不能直接被现有代码信任。若以后改用自签，需显式配置受信根/证书 pin 并传入 iroh 的 TLS 配置，不能仅添加 URL 或关闭验证。本部署已采用公共 CA 证书，不需要这项改造。本次未修改 `mobile/`、`src-tauri/`。

## 证书维护

中继配置：`/etc/polaris-relay/config.toml`；二进制：`/opt/polaris-relay/iroh-relay-v1.0.2`。注意 1.0.x 的 `https_bind_addr` 和 `quic_bind_addr` 必须放在 `[tls]` 内，旧 `docker/relay/config.toml` 顶层 HTTPS 示例不适用本次配置。

Caddy 继续为既有 geo 域名自动续签。`polaris-relay-cert.timer` 每小时运行 `sync-cert.sh`，从现有 `migao-caddy-data` volume 复制**仅该域名**的证书。证书/私钥为 `root:polaris-relay 640`，目录 `750`。脚本核对域名、剩余有效期和密钥匹配，仅在内容变化时重启 relay；不会重启或修改 Caddy。relay 重启时客户端需重连。

```bash
sudo systemctl status polaris-relay polaris-relay-cert.timer --no-pager
sudo systemctl start polaris-relay-cert.service
sudo journalctl -u polaris-relay -u polaris-relay-cert.service --since today
```

若将来 Caddy volume、ACME issuer 或域名变更，需要同步调整 `/opt/polaris-relay/sync-cert.sh` 的证书来源路径。当前依赖 sslip.io DNS 服务；迁移到自有域名时须同步证书与客户端 URL。

## 更新与回滚

网关更新先在仓库运行 `node --test cloud/ai-gateway/test/*.test.mjs`，仅上传该目录，不上传 secrets 文件。部署命令示例（PowerShell）：

```powershell
scp -r cloud/ai-gateway lighthouse-sg:/home/ubuntu/.polaris-deploy/
ssh lighthouse-sg "sudo cp -a /home/ubuntu/.polaris-deploy/ai-gateway/. /opt/polaris-ai/"
ssh lighthouse-sg "sudo cp -a /etc/polaris-ai/config.env /etc/polaris-ai/config.env.before-update"
ssh lighthouse-sg "cd /opt/polaris-ai && sudo env GATEWAY_TAG=2026.10.06.2 docker compose build && sudo env GATEWAY_TAG=2026.10.06.2 docker compose up -d"
node --dns-result-order=ipv4first cloud/ai-gateway/scripts/check-public.mjs
```

版本号每次递增。`config.env` 独立于源码，更新不会覆盖密钥或能力配置。Dockerfile 在构建时运行同一组测试，不需要 npm install。查看状态：`cd /opt/polaris-ai && sudo docker compose ps`；查看脱敏日志：`sudo docker compose logs --tail=100 gateway`。

回滚到本次已验证镜像（在服务器执行；如果本次升级改变了运行配置，先恢复相应的 `config.env.before-update`）：

```bash
cd /opt/polaris-ai
sudo env GATEWAY_TAG=2026.10.06.1 docker compose up -d --no-build
curl -fsS http://127.0.0.1:8788/v1/health
```

换密钥时使用受限临时文件和 `sudo install -o root -g root -m 600` 覆盖 `/etc/polaris-ai/secrets.env`，立即删除中转文件，再 `sudo docker compose up -d --force-recreate gateway`。不得把 key 放在命令参数中。

中继升级先下载指定版本并核对发布包 SHA-256，安装成新的带版本文件名，保留 `iroh-relay-v1.0.2` 和旧配置。只修改 `polaris-relay.service` 的 `ExecStart`，然后：

```bash
sudo systemctl daemon-reload
sudo systemctl restart polaris-relay
```

回滚将 `ExecStart` 恢复为 `/opt/polaris-relay/iroh-relay-v1.0.2 --config-path /etc/polaris-relay/config.toml`，恢复与该版本匹配的配置，再执行上述两条命令。升级协议版本前核对两个客户端锁文件。仓库 `cloud/relay/install.sh` 仅供首次安装，已有服务会拒绝覆盖。

Caddy 实际文件为 `/opt/migao-vn/Caddyfile`，备份为 `/opt/migao-vn/Caddyfile.polaris-backup-20261006T075906Z`。本次操作通过 `cloud/ai-gateway/scripts/install-caddy-route.py` 完成：备份、候选文件 validate、原 inode 写回、reload，失败自动恢复。

回滚网关路由时，只移除 geo 内新增 handle_path 并恢复该站点原 reverse_proxy，保留之后其他业务的改动。若确认 Caddy 自本次部署后无其他改动，可按以下命令恢复完整部署前备份：

```bash
sudo docker cp /opt/migao-vn/Caddyfile.polaris-backup-20261006T075906Z migao-origin-tls:/tmp/polaris-caddy-rollback
sudo docker exec migao-origin-tls caddy validate --config /tmp/polaris-caddy-rollback --adapter caddyfile
# 上一步成功后执行；保留 inode，避免现有单文件 bind mount 仍指向旧内容。
sudo sh -c 'cat /opt/migao-vn/Caddyfile.polaris-backup-20261006T075906Z > /opt/migao-vn/Caddyfile'
sudo docker exec migao-origin-tls caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
```

不要 restart Caddy 或对现有根目录 compose 执行 down。本次网关和中继均使用独立服务名。

## 验证记录与复测

2026-10-06 15:56–16:09（UTC+8）的结果：

| 项目 | 结果 |
| --- | --- |
| 本地 Node 24 与服务器镜像 Node 22 测试 | 11/11 通过；验签、时间边界、缓存/公钥替换、CORS、限流、body 上限、SSE 首块即时返回、取消/超时、音频与图片处理 |
| 公网 HTTPS health | 200；auth ready；images generations；speech minimax |
| 三个 POST 无断言/坏断言 | 六种组合均 401，未调用上游 |
| 三种手机 Origin 预检 | 均 204；其他 Origin 403 |
| 容器直接调用 LLM Responses | 200 SSE，收到 text delta 与 response.completed |
| 图片官方兼容 generations 路由 | 200，gpt-image-1 返回一张图片；已启用；因该路由成功，未再尝试 Responses image_generation 工具 |
| MiniMax 官方 t2a_v2 | HTTP 200、业务码 0，返回 25,332 字节音频；已启用 |
| 网关使用真实账号断言的完整公网生成链路 | 未测：没有用户账号登录凭据或合法断言；通过验签单测、模拟上游集成测试和容器内部真实上游请求分段验证，没有新增公开旁路 |
| relay 本机 HTTPS /ping | 200，正常验证 Let's Encrypt 证书，未使用 -k |
| relay 本机协议 | iroh-relay-v2；两个临时 Ed25519 身份通过 TLS exporter 认证，A→B→A 数据包往返通过 |
| relay 本机 UDP 7842 | 收到 QUIC Version Negotiation；验证双向 UDP，不代表完整地址发现流程已测 |
| relay 公网 | 8443 TCP 超时、7842 UDP 无响应；需控制台放行并复测，不能宣称已经公网可用 |
| 现有业务 | 原容器均继续运行；原 geo/origin/canvas-origin 页面仍可访问；Caddy 未重启 |

公网无密钥烟测：

```powershell
node --dns-result-order=ipv4first cloud/ai-gateway/scripts/check-public.mjs
node cloud/relay/probe.mjs https://geo.43.156.236.227.sslip.io:8443 43.156.236.227
```

Windows 当前网络的虚拟 IPv6/DNS 路径偶有超时，网关烟测使用 `ipv4first` 已通过。中继探测显式连公网 IPv4，同时保留域名 SNI 和证书验证。

服务器本机 relay 协议复测（从仓库 PowerShell 执行，复用已有 Node 镜像；该临时容器不加载密钥）：

```powershell
Get-Content -Raw cloud/relay/probe.mjs | ssh lighthouse-sg "sudo docker run --rm -i --network host --read-only --cap-drop ALL --security-opt no-new-privileges --entrypoint node polaris-ai-gateway:2026.10.06.1 --input-type=module - https://geo.43.156.236.227.sslip.io:8443 127.0.0.1"
```

真实上游复测（会产生少量模型/图片/语音用量，不属于日常 health）：

```bash
cd /opt/polaris-ai
sudo docker compose exec -T gateway node scripts/probe.mjs
```

探测脚本只输出状态、完成标记、图片数量、音频字节数与脱敏错误码，不输出密钥、生成内容或完整 prompt。首次探测结果保存在服务器 `/home/ubuntu/.polaris-deploy/probe-result.json`。所有仓库改动均限制在 `cloud/ai-gateway/`、`cloud/relay/` 与本说明，没有提交 git。
