/**
 * 画布可切换项：超时、上限、选中色、Figma 地址。
 * 1280×720 是幻灯片坐标系，两档共用，不随档案改。
 * 缺省用档案里的值；调用方显式传入的非法值直接拒绝。
 */
import documentJson from "./canvas.profiles.json";

export interface CanvasConfig {
  saveFlashMs: number;
  exportFlashMs: number;
  hintMs: number;
  figmaCopyFlashMs: number;
  formatDebounceMs: number;
  inputDebounceMs: number;
  bubbleDebounceMs: number;
  historyLimit: number;
  minFontPx: number;
  minBoxPx: number;
  imageInsertWidth: number;
  imageFallbackHeight: number;
  fitPadPx: number;
  zoomMin: number;
  zoomMax: number;
  zoomStep: number;
  fitFloor: number;
  wheelZoomFactor: number;
  frontZ: number;
  backZ: number;
  insertZ: number;
  selectionColor: string;
  guideColor: string;
  highlightColor: string;
  fontSizes: readonly number[];
  figmaHomeUrl: string;
  figmaPluginUrl: string;
  figmaTokenUrl: string;
  linkPrompt: string;
}

export interface CanvasDocument {
  stageWidth: number;
  stageHeight: number;
  profiles: Record<string, CanvasConfig>;
}

const PROFILE_FIELDS = [
  "saveFlashMs", "exportFlashMs", "hintMs", "figmaCopyFlashMs",
  "formatDebounceMs", "inputDebounceMs", "bubbleDebounceMs", "historyLimit", "minFontPx", "minBoxPx",
  "imageInsertWidth", "imageFallbackHeight", "fitPadPx", "zoomMin", "zoomMax",
  "zoomStep", "fitFloor", "wheelZoomFactor", "frontZ", "backZ", "insertZ",
  "selectionColor", "guideColor", "highlightColor", "fontSizes",
  "figmaHomeUrl", "figmaPluginUrl", "figmaTokenUrl", "linkPrompt",
] as const;

type ProfileField = (typeof PROFILE_FIELDS)[number];
export type CanvasOverride = Partial<CanvasConfig> & { id?: string };

function fail(message: string): never {
  throw new Error(message);
}

function posInt(label: string, value: unknown, max: number): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > max) {
    fail(`${label} 必须是 1 到 ${max} 的整数`);
  }
  return value;
}

function posNumber(label: string, value: unknown, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || !(value > 0) || value > max) {
    fail(`${label} 必须是大于 0 且不超过 ${max} 的数字`);
  }
  return value;
}

function hexColor(label: string, value: unknown): string {
  if (typeof value !== "string" || !/^#[0-9a-fA-F]{6}$/.test(value)) fail(`${label} 必须是 #rrggbb`);
  return value;
}

function httpUrl(label: string, value: unknown): string {
  if (typeof value !== "string") fail(`${label} 必须是字符串`);
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    fail(`${label} 不是合法地址`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") fail(`${label} 只接受 HTTP(S)`);
  if (!url.hostname) fail(`${label} 缺少主机名`);
  return value;
}

function asConfig(raw: unknown, label: string): CanvasConfig {
  if (!raw || typeof raw !== "object") fail(`${label} 不是配置对象`);
  const source = raw as Record<string, unknown>;
  const pick = <T>(key: ProfileField): T => {
    if (!(key in source)) fail(`${label} 缺少 ${key}`);
    return source[key] as T;
  };
  const config: CanvasConfig = {
    saveFlashMs: posInt("保存提示", pick("saveFlashMs"), 120_000),
    exportFlashMs: posInt("导出提示", pick("exportFlashMs"), 120_000),
    hintMs: posInt("引导提示", pick("hintMs"), 120_000),
    figmaCopyFlashMs: posInt("复制提示", pick("figmaCopyFlashMs"), 120_000),
    formatDebounceMs: posInt("格式防抖", pick("formatDebounceMs"), 10_000),
    inputDebounceMs: posInt("输入防抖", pick("inputDebounceMs"), 10_000),
    bubbleDebounceMs: posInt("气泡防抖", pick("bubbleDebounceMs"), 10_000),
    historyLimit: posInt("历史步数", pick("historyLimit"), 500),
    minFontPx: posInt("最小字号", pick("minFontPx"), 256),
    minBoxPx: posInt("最小尺寸", pick("minBoxPx"), 512),
    imageInsertWidth: posInt("插图宽度", pick("imageInsertWidth"), 4096),
    imageFallbackHeight: posInt("插图高度", pick("imageFallbackHeight"), 4096),
    fitPadPx: posInt("适应边距", pick("fitPadPx"), 400),
    zoomMin: posNumber("最小缩放", pick("zoomMin"), 8),
    zoomMax: posNumber("最大缩放", pick("zoomMax"), 8),
    zoomStep: posNumber("缩放步进", pick("zoomStep"), 2),
    fitFloor: posNumber("适应下限", pick("fitFloor"), 1),
    wheelZoomFactor: posNumber("滚轮缩放", pick("wheelZoomFactor"), 2),
    frontZ: posInt("置顶层级", pick("frontZ"), 1000),
    backZ: posInt("置底层级", pick("backZ"), 1000),
    insertZ: posInt("插入层级", pick("insertZ"), 1000),
    selectionColor: hexColor("选中色", pick("selectionColor")),
    guideColor: hexColor("参考线色", pick("guideColor")),
    highlightColor: hexColor("高亮色", pick("highlightColor")),
    fontSizes: Object.freeze(
      (Array.isArray(source.fontSizes) ? source.fontSizes : fail("字号列表必须是数组")).map((size, index) =>
        posInt(`字号${index + 1}`, size, 512),
      ),
    ),
    figmaHomeUrl: httpUrl("Figma 首页", pick("figmaHomeUrl")),
    figmaPluginUrl: httpUrl("Figma 插件", pick("figmaPluginUrl")),
    figmaTokenUrl: httpUrl("Figma 令牌页", pick("figmaTokenUrl")),
    linkPrompt: (() => {
      const prompt = pick<unknown>("linkPrompt");
      if (typeof prompt !== "string" || !prompt.trim()) fail("链接占位不能为空");
      return prompt;
    })(),
  };
  if (config.zoomMin >= config.zoomMax) fail("最小缩放必须小于最大缩放");
  if (config.zoomStep <= 1) fail("缩放步进必须大于 1");
  if (config.fitFloor >= 1) fail("适应下限必须小于 1");
  if (config.fontSizes.length === 0) fail("字号列表不能为空");
  if (config.frontZ <= config.backZ) fail("置顶层级必须高于置底层级");
  return config;
}

export function loadCanvasDocument(raw: unknown): CanvasDocument {
  if (!raw || typeof raw !== "object") fail("画布配置不是对象");
  const doc = raw as Record<string, unknown>;
  const stageWidth = posInt("画布宽度", doc.stageWidth, 8192);
  const stageHeight = posInt("画布高度", doc.stageHeight, 8192);
  if (!doc.profiles || typeof doc.profiles !== "object") fail("画布配置缺少 profiles");
  const profiles: Record<string, CanvasConfig> = {};
  for (const [id, profile] of Object.entries(doc.profiles as Record<string, unknown>)) {
    profiles[id] = Object.freeze(asConfig(profile, id));
  }
  if (!profiles.polaris) fail("画布配置缺少 polaris 档案");
  return Object.freeze({ stageWidth, stageHeight, profiles });
}

const DOCUMENT = loadCanvasDocument(documentJson);
export const STAGE_WIDTH = DOCUMENT.stageWidth;
export const STAGE_HEIGHT = DOCUMENT.stageHeight;

export function resolveCanvasConfig(input: CanvasOverride = {}): CanvasConfig {
  const id = input.id ?? "polaris";
  const base = DOCUMENT.profiles[id];
  if (!base) fail(`未知画布档案: ${id}`);
  const merged: Record<string, unknown> = { ...base };
  for (const field of PROFILE_FIELDS) {
    if (input[field] !== undefined) merged[field] = input[field];
  }
  return Object.freeze(asConfig(merged, id));
}

export const defaultCanvas = resolveCanvasConfig();

export function rgbChannels(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
}

/** 选中框样式。默认档案的颜色与原来写死的 Figma 蓝/红一致。 */
export function overlayCss(config: CanvasConfig = defaultCanvas): string {
  const select = config.selectionColor;
  const guide = config.guideColor;
  const rgb = rgbChannels(select);
  return `
      :root{--edscale:1;}
      #__obj{position:fixed;z-index:2147483600;pointer-events:none;border:calc(1.25px/var(--edscale)) solid ${select};}
      #__obj .__h{position:absolute;width:calc(9px/var(--edscale));height:calc(9px/var(--edscale));background:#fff;border:calc(1.25px/var(--edscale)) solid ${select};border-radius:calc(1.5px/var(--edscale));pointer-events:auto;box-shadow:0 0 calc(3px/var(--edscale)) rgba(0,0,0,.18);}
      #__obj .__h:hover{background:${select};}
      #__sz{position:absolute;left:50%;top:100%;transform:translate(-50%,calc(6px/var(--edscale)));background:${select};color:#fff;font:500 calc(11px/var(--edscale))/1.5 -apple-system,'Segoe UI',sans-serif;padding:calc(2px/var(--edscale)) calc(7px/var(--edscale));border-radius:calc(4px/var(--edscale));white-space:nowrap;pointer-events:none;font-variant-numeric:tabular-nums;}
      .__hov{outline:calc(2px/var(--edscale)) solid rgba(${rgb},.65)!important;outline-offset:0;cursor:move;}
      #__gv{position:fixed;top:0;bottom:0;width:0;border-left:calc(1px/var(--edscale)) solid ${guide};z-index:2147483599;pointer-events:none;display:none;}
      #__gh{position:fixed;left:0;right:0;height:0;border-top:calc(1px/var(--edscale)) solid ${guide};z-index:2147483599;pointer-events:none;display:none;}
      .__msel{outline:calc(1.5px/var(--edscale)) solid ${select}!important;outline-offset:0;}
      #__rb{position:fixed;border:calc(1px/var(--edscale)) solid rgba(${rgb},.9);background:rgba(${rgb},.08);z-index:2147483601;pointer-events:none;display:none;}
      #__meas{position:fixed;inset:0;pointer-events:none;z-index:2147483602;display:none;}
      #__meas .__mlh{position:absolute;height:calc(1px/var(--edscale));background:${guide};display:none;}
      #__meas .__mlv{position:absolute;width:calc(1px/var(--edscale));background:${guide};display:none;}
      #__meas .__mt{position:absolute;transform:translate(-50%,-50%);background:${guide};color:#fff;font:500 calc(10.5px/var(--edscale))/1.6 -apple-system,'Segoe UI',sans-serif;padding:calc(1px/var(--edscale)) calc(5px/var(--edscale));border-radius:calc(3px/var(--edscale));white-space:nowrap;display:none;font-variant-numeric:tabular-nums;}
    `;
}

export function stepZoom(current: number, direction: "in" | "out", config: CanvasConfig = defaultCanvas): number {
  const next = direction === "in" ? current * config.zoomStep : current / config.zoomStep;
  return Math.min(config.zoomMax, Math.max(config.zoomMin, +next.toFixed(3)));
}

export function scaleZoom(current: number, factor: number, config: CanvasConfig = defaultCanvas): number {
  return Math.min(config.zoomMax, Math.max(config.zoomMin, +(current * factor).toFixed(4)));
}

export function fitScaleFor(clientWidth: number, clientHeight: number, config: CanvasConfig = defaultCanvas): number {
  const fw = (clientWidth - config.fitPadPx) / STAGE_WIDTH;
  const fh = (clientHeight - config.fitPadPx) / STAGE_HEIGHT;
  return Math.max(config.fitFloor, Math.min(fw, fh));
}

export function clampFontPx(size: number, config: CanvasConfig = defaultCanvas): number {
  return Math.max(config.minFontPx, size);
}

export function clampBoxPx(size: number, config: CanvasConfig = defaultCanvas): number {
  return Math.max(config.minBoxPx, size);
}

/** 连续快照压栈。与栈顶相同则返回原数组；超出上限时丢掉最旧的一步。 */
export function appendHistory<T>(entries: readonly T[], next: T, limit: number, same: (a: T, b: T) => boolean): readonly T[] {
  posInt("历史步数", limit, 500);
  const top = entries[entries.length - 1];
  if (top && same(top, next)) return entries;
  const out = entries.slice();
  out.push(next);
  while (out.length > limit) out.shift();
  return out;
}
