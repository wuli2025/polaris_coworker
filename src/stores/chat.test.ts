import { describe, expect, it } from "vitest";
import { parseArtifacts } from "./chat";

describe("parseArtifacts", () => {
  it("keeps displayable string paths and ignores malformed entries", () => {
    const content =
      '完成。<!--POLARIS_ARTIFACTS:["/tmp/report.pdf",42,null,{"path":"bad"},"/tmp/tool.js"]-->';

    expect(parseArtifacts(content)).toEqual({
      text: "完成。",
      artifacts: ["/tmp/report.pdf"],
    });
  });

  it("does not throw when a model emits an empty or invalid marker", () => {
    expect(parseArtifacts("正文<!--POLARIS_ARTIFACTS:[]-->")).toEqual({
      text: "正文",
      artifacts: [],
    });
    expect(parseArtifacts("正文<!--POLARIS_ARTIFACTS:[oops]-->")).toEqual({
      text: "正文",
      artifacts: [],
    });
  });
});
