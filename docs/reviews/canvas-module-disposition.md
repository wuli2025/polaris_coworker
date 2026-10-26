# 成品画布 · 审查意见处置

| 问题 | 严重程度 | 处置 | 修改 | 复测 |
| --- | --- | --- | --- | --- |
| 布尔值和 `true` 字号能绕过校验 | 中 | 采纳 | 数字、颜色、地址先看真实类型；字号不再 `Number()` | `canvasConfig.test.ts` 覆盖这三类非法输入 |
| iframe 内滚轮仍写死 1.12 | 中 | 采纳 | `wheelGuard` 改为 `defaultCanvas.wheelZoomFactor`。默认档案仍是 1.12 | 源码断言编辑器不再出现字面量 `1.12` |
| 输入历史防抖仍是 600 | 中 | 采纳 | 新增 `inputDebounceMs`，`polaris` 为 600 | 两档解析结果不同；编辑器调用该字段 |
| `ArtifactEditor.vue` 超过 500 行 | — | 不在本次拆完。功能树已点名 | 只抽走配置、历史压栈、缩放和适应缩放 | 行数检查：`src/components/artifact` 0 个超限 |

第 2 轮结论是 PASS。没有未关闭的阻塞项。
