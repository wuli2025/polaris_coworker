# 部署配置模块 · 审查意见处置

| 问题 | 严重程度 | 处置 | 修改 | 复测 |
| --- | --- | --- | --- | --- |
| Docker 两个构建阶段都没复制 `config/deploy.json` | 高 | 采纳 | `Dockerfile` 的 web 与 server 阶段都 `COPY config/deploy.json` | 路径按 `include_str!` 和 `src/config/deploy.ts` 的相对导入核对。没有跑完整镜像构建。 |
| JSON 端口 0 绕过非零校验 | 中 | 采纳 | `validate_documented` 与 `requirePort` | `cargo test -p polaris-runtime deploy` 5 通过；`npx vitest run src/config/deploy.test.ts` 5 通过 |
| 设备网端口错误进不了台账，`mesh_sync` 仍成功 | 中 | 采纳 | `set_err` 补记录；`reconcile_once` 返回错误；刷新失败后仍读台账 | `cargo test -p polaris-app --lib bad_port_config` 1 通过 |
| 非法手机更新端点被当成断网 | 中 | 采纳 | `assertUpdateEndpoints`；设置页单独显示配置错误 | 同上 vitest 覆盖空请求、非法首项、合法端点的网络失败继续 |
| 测试文件导入手机模块，Docker 的 `vue-tsc` 会找不到它 | 高 | 采纳。第 2 轮提出。按审查建议排除生产类型检查里的测试文件，不把手机源码拷进服务镜像 | `tsconfig.json` 排除 `src/**/*.test.ts` 与 `src/**/*.spec.ts`。Vitest 仍单独跑这些测试 | `npx vue-tsc --noEmit` 退出码 0。没有开第 3 轮 Codex |

未采纳的范围：118 个历史超长文件、桌面 `generate_handler!` 与 `apihub` 双分发。两轮审查都没有把它们当成这次的阻塞项。

明文账号中心仍然要界面勾选后才发送登录凭据。配置里的默认地址不等于登录成功。
