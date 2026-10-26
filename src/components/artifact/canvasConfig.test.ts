import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  STAGE_HEIGHT,
  STAGE_WIDTH,
  appendHistory,
  clampFontPx,
  defaultCanvas,
  fitScaleFor,
  overlayCss,
  resolveCanvasConfig,
  rgbChannels,
  stepZoom,
} from "./canvasConfig";

describe("canvas config", () => {
  it("resolves two profiles into different timings, limits, and colors", () => {
    const polaris = resolveCanvasConfig();
    const ink = resolveCanvasConfig({ id: "ink" });
    expect(polaris).toEqual(defaultCanvas);
    expect(ink.saveFlashMs).not.toBe(polaris.saveFlashMs);
    expect(ink.inputDebounceMs).not.toBe(polaris.inputDebounceMs);
    expect(ink.wheelZoomFactor).not.toBe(polaris.wheelZoomFactor);
    expect(ink.historyLimit).not.toBe(polaris.historyLimit);
    expect(ink.selectionColor).not.toBe(polaris.selectionColor);
    expect(ink.fontSizes).not.toEqual(polaris.fontSizes);
    expect(stepZoom(1, "in", polaris)).not.toBe(stepZoom(1, "in", ink));
    expect(fitScaleFor(1480, 920, polaris)).not.toBe(fitScaleFor(1480, 920, ink));
    expect(clampFontPx(10, polaris)).not.toBe(clampFontPx(10, ink));
    expect(overlayCss(polaris)).toContain(polaris.selectionColor);
    expect(overlayCss(polaris)).toContain(`rgba(${rgbChannels(polaris.selectionColor)},.65)`);
    expect(overlayCss(ink)).toContain(ink.guideColor);
    expect(overlayCss(ink)).not.toContain(polaris.selectionColor);
  });

  it("rejects an invalid override instead of keeping the working default", () => {
    expect(() => resolveCanvasConfig({ saveFlashMs: 0 })).toThrow(/保存提示/);
    expect(() => resolveCanvasConfig({ selectionColor: "blue" })).toThrow(/选中色/);
    expect(() => resolveCanvasConfig({ zoomMin: true as unknown as number })).toThrow(/最小缩放/);
    expect(() => resolveCanvasConfig({ fontSizes: [true] as unknown as number[] })).toThrow(/字号/);
    expect(() => resolveCanvasConfig({ figmaHomeUrl: 12 as unknown as string })).toThrow(/Figma 首页/);
    expect(() => resolveCanvasConfig({ id: "missing" })).toThrow(/未知画布档案/);
    const again = resolveCanvasConfig();
    expect(again.saveFlashMs).toBe(defaultCanvas.saveFlashMs);
    expect(again.fontSizes).not.toBe(resolveCanvasConfig().fontSizes);
  });

  it("trims history with the profile limit and leaves an unchanged stack alone", () => {
    const ink = resolveCanvasConfig({ id: "ink" });
    const full = Array.from({ length: ink.historyLimit }, (_, index) => index);
    const trimmed = appendHistory(full, ink.historyLimit, ink.historyLimit, (a, b) => a === b);
    expect(trimmed).toHaveLength(ink.historyLimit);
    expect(trimmed[trimmed.length - 1]).toBe(ink.historyLimit);
    expect(trimmed[0]).toBe(1);
    const same = appendHistory(trimmed, ink.historyLimit, ink.historyLimit, (a, b) => a === b);
    expect(same).toBe(trimmed);
  });

  it("keeps the slide stage size in the editor frame styles", () => {
    const editor = readFileSync(new URL("../ArtifactEditor.vue", import.meta.url), "utf8");
    const rail = readFileSync(new URL("./ArtifactRail.vue", import.meta.url), "utf8");
    expect(editor).toContain("defaultCanvas.inputDebounceMs");
    expect(editor).toContain("defaultCanvas.wheelZoomFactor");
    expect(editor).not.toContain("pushHistory(600)");
    expect(editor).not.toContain("1.12");
    expect(editor).toContain(`${STAGE_WIDTH}px`);
    expect(editor).toContain(`${STAGE_HEIGHT}px`);
    expect(rail).toContain(`${STAGE_WIDTH}px`);
    expect(rail).toContain(`${STAGE_HEIGHT}px`);
  });
});
