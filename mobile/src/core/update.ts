/**
 * 手机壳远程更新检查。端点列表在仓库根 `config/deploy.json` 的
 * `mobileUpdateEndpoints`，与桌面 `desktopUpdateEndpoints` 分开维护。
 * 发版约定:GitHub Release 固定附两个资产 —— `mobile-latest.json` + `polaris-mobile.apk`,
 * 资产名不带版本号,`releases/latest/download/<名字>` 才能永远指向最新。
 *
 * 版本比较只认 versionCode(单调整数,与 android/app/build.gradle 同步),
 * 不解析语义版本 —— 与 Android 包管理器的口径一致,永不歧义。
 *
 * 下载不走 App 内:点下载链接 = 顶层导航到外部域,Capacitor 会交给系统浏览器
 * (ACTION_VIEW),浏览器下载 APK 后用户点开即装,无需任何原生插件。
 */

import deploy from "../../../config/deploy.json";

export const APP_VERSION = "1.5";
/** 与 android/app/build.gradle 的 versionCode 保持同步(出包时一起 +1)。 */
export const APP_VERSION_CODE = 6;

export interface MobileLatest {
  version: string;
  versionCode: number;
  /** 首选下载地址(建议填 gh-proxy 镜像,国内直连快)。 */
  url: string;
  notes?: string;
  /** 备用下载地址(GitHub 直连等)。 */
  mirrors?: string[];
}

const ENDPOINTS = deploy.mobileUpdateEndpoints;

export class UpdateConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UpdateConfigError";
  }
}

/** 配置错误要在发请求前暴露。空列表或非法地址不能伪装成网络失败。 */
export function assertUpdateEndpoints(endpoints: readonly string[]): void {
  if (endpoints.length === 0) {
    throw new UpdateConfigError("手机更新端点列表是空的");
  }
  for (const endpoint of endpoints) {
    let url: URL;
    try {
      url = new URL(endpoint);
    } catch {
      throw new UpdateConfigError(`手机更新端点不是合法地址: ${endpoint}`);
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      throw new UpdateConfigError(`手机更新端点只接受 HTTP(S): ${endpoint}`);
    }
    if (!url.hostname) {
      throw new UpdateConfigError(`手机更新端点缺少主机名: ${endpoint}`);
    }
  }
}

async function fetchOne(url: string): Promise<MobileLatest | null> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(url, { signal: ctl.signal, cache: "no-store" });
    if (!r.ok) return null;
    const j = (await r.json()) as MobileLatest;
    if (typeof j?.versionCode !== "number" || typeof j?.url !== "string") return null;
    return j;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

/** 配置先校验。合法端点里，网络失败继续试下一个；全部失败才返回 null。 */
export async function fetchLatestFrom(
  endpoints: readonly string[],
  load: (url: string) => Promise<MobileLatest | null>,
): Promise<MobileLatest | null> {
  assertUpdateEndpoints(endpoints);
  for (const endpoint of endpoints) {
    const found = await load(endpoint);
    if (found) return found;
  }
  return null;
}

/** 逐端点尝试,拿到第一份合法 latest 即返回;全挂返回 null(离线/端点未布)。 */
export async function fetchLatest(): Promise<MobileLatest | null> {
  return fetchLatestFrom(ENDPOINTS, fetchOne);
}

export function hasUpdate(l: MobileLatest): boolean {
  return l.versionCode > APP_VERSION_CODE;
}

/** 下载地址候选:主 url + 镜像,过滤空串。 */
export function downloadUrls(l: MobileLatest): string[] {
  return [l.url, ...(l.mirrors ?? [])].filter(Boolean);
}
