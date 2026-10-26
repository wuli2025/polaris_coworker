import { describe, expect, it } from "vitest";
import { humanizeError } from "./humanizeError";

describe("humanizeError", () => {
  it("内置共享额度的出路不会被 429/余额关键词分支吞掉", () => {
    const raw =
      "MODEL_RATE_LIMIT: 模型请求受到限流，请稍后重试。 提供商原因：429 insufficient balance" +
      "（当前用的是 Polaris 内置的共享免费额度，可能已用完或正忙。到「设置 → API 供应商 → MiniMax」填上你自己的 key 即可继续使用。）";
    const out = humanizeError(new Error(raw));
    expect(out).toContain("内置的共享免费额度");
    expect(out).toContain("填上你自己的 key");
  });

  it("用户自己的 key 出错时仍走原来的分支", () => {
    expect(humanizeError(new Error("MODEL_RATE_LIMIT: 429"))).toContain("限流");
  });
});
