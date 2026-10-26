/**
 * 传输层 —— 手机与「当前连着的那台电脑」之间的唯一通道。
 *
 * 当前连接(base + token)由 connect.ts 写入;这里只负责发请求:
 *  - invoke(cmd,args)  → POST {base}/api/invoke   (聊天/文件/工作等命令)
 *  - listen(topic,cb)  → {base}/ws?token=          (chat:stream 等事件)
 *  - upload / fileFetch / fileUrl                  (附件与产物)
 *  - collab.*          → {base}/api/collab/*
 *
 * base 通常是 iroh 隧道的本地回环口(http://127.0.0.1:18617),对上层透明。
 */

const BASE_KEY = "polaris.v2.base";
const TOKEN_KEY = "polaris.v2.token";

let base = localStorage.getItem(BASE_KEY) ?? "";
let token = localStorage.getItem(TOKEN_KEY) ?? "";

export function getBase(): string {
  return base;
}
export function getToken(): string {
  return token;
}
/** 换连接(切电脑 / 重新登录):写入并重连 WS。 */
export function setConnection(b: string, t: string): void {
  base = b.trim().replace(/\/+$/, "");
  token = t;
  if (base) localStorage.setItem(BASE_KEY, base);
  else localStorage.removeItem(BASE_KEY);
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
  resetWs();
}

export class NetError extends Error {
  status?: number;
  constructor(msg: string, status?: number) {
    super(msg);
    this.status = status;
  }
}

let onUnauthorized: (() => void) | null = null;
/** 会话失效(电脑上撤销了这台手机 / token 过期)时的统一出口。 */
export function setOnUnauthorized(cb: () => void): void {
  onUnauthorized = cb;
}

function authHeaders(): Record<string, string> {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function rawFetch(path: string, init?: RequestInit): Promise<Response> {
  if (!base) throw new NetError("还没有连上电脑");
  try {
    return await fetch(base + path, init);
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new NetError("连不上电脑,请确认它开着并联网");
  }
}

export async function parseJson<T>(res: Response, what = "电脑"): Promise<T> {
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      if (res.ok) throw new NetError(`${what}返回了非 JSON`);
    }
  }
  if (!res.ok) {
    if (res.status === 401 && token && onUnauthorized) onUnauthorized();
    const msg =
      (data as { error?: string } | null)?.error ||
      (res.status === 401 ? "登录已失效,请重新连接" : `请求失败(HTTP ${res.status})`);
    throw new NetError(msg, res.status);
  }
  return data as T;
}

export async function invoke<T = unknown>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const res = await rawFetch("/api/invoke", {
    method: "POST",
    headers: { "content-type": "application/json", ...authHeaders() },
    body: JSON.stringify({ cmd, args: args ?? {} }),
  });
  return parseJson<T>(res);
}

export async function get<T>(path: string): Promise<T> {
  return parseJson<T>(await rawFetch(path, { headers: authHeaders() }));
}

export async function post<T>(path: string, body?: unknown): Promise<T> {
  const res = await rawFetch(path, {
    method: "POST",
    headers: { "content-type": "application/json", ...authHeaders() },
    body: JSON.stringify(body ?? {}),
  });
  return parseJson<T>(res);
}

/** 上传文件 → 电脑上的临时路径(喂 chat_attach_files 等)。 */
export async function upload(
  files: File[] | FileList,
): Promise<Array<{ name: string; path: string; size: number }>> {
  const fd = new FormData();
  for (const f of Array.from(files as ArrayLike<File>)) fd.append("files", f, f.name);
  const res = await rawFetch("/api/upload", { method: "POST", headers: authHeaders(), body: fd });
  const j = await parseJson<{ files?: Array<{ name: string; path: string; size: number }> }>(res);
  return j.files ?? [];
}

/** 取文件内容,token 走请求头不进 URL(HTML/SVG/文本预览用,塞进 sandbox iframe srcdoc)。 */
export async function fileFetch(path: string, signal?: AbortSignal): Promise<Response> {
  const qs = new URLSearchParams({ path });
  return rawFetch(`/api/file?${qs.toString()}`, { headers: authHeaders(), signal });
}

/** 图片/音视频元素直载用的 URL(元素请求带不了头,token 只能走 query)。支持 Range,视频可拖进度。 */
export function fileUrl(path: string): string {
  const qs = new URLSearchParams({ path });
  if (token) qs.set("token", token);
  return `${base}/api/file?${qs.toString()}`;
}

// ── WebSocket:按 topic 分发电脑 emit 的事件 ──────────

const wsListeners = new Map<string, Set<(p: unknown) => void>>();
let ws: WebSocket | null = null;
let reconnect: ReturnType<typeof setTimeout> | null = null;
const BACKOFF_MIN = 1500;
const BACKOFF_MAX = 15000;
let backoff = BACKOFF_MIN;
const statusCbs = new Set<(connected: boolean) => void>();

export function onWsStatus(cb: (c: boolean) => void): () => void {
  statusCbs.add(cb);
  return () => statusCbs.delete(cb);
}

function ensureWs(): void {
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
  if (!base) return;
  try {
    ws = new WebSocket(`${base.replace(/^http/, "ws")}/ws${token ? `?token=${encodeURIComponent(token)}` : ""}`);
  } catch {
    ws = null;
    return;
  }
  const socket = ws;
  socket.onopen = () => {
    if (ws !== socket) return;
    backoff = BACKOFF_MIN;
    for (const cb of statusCbs) cb(true);
  };
  socket.onmessage = (e) => {
    if (ws !== socket) return;
    try {
      const { topic, payload } = JSON.parse(e.data as string) as { topic: string; payload: unknown };
      const set = wsListeners.get(topic);
      if (set) for (const cb of set) cb(payload);
    } catch {
      /* 忽略坏帧 */
    }
  };
  socket.onclose = () => {
    if (ws !== socket) return;
    ws = null;
    for (const cb of statusCbs) cb(false);
    if (reconnect) clearTimeout(reconnect);
    if (wsListeners.size > 0) {
      reconnect = setTimeout(ensureWs, backoff);
      backoff = Math.min(backoff * 2, BACKOFF_MAX);
    }
  };
  socket.onerror = () => {
    if (ws !== socket) return;
    try {
      socket.close();
    } catch {
      /* ignore */
    }
  };
}

export function listen<T = unknown>(topic: string, cb: (payload: T) => void): () => void {
  let set = wsListeners.get(topic);
  if (!set) {
    set = new Set();
    wsListeners.set(topic, set);
  }
  const fn = cb as (p: unknown) => void;
  set.add(fn);
  ensureWs();
  return () => {
    set!.delete(fn);
    if (set!.size === 0) wsListeners.delete(topic);
  };
}

export function resetWs(): void {
  if (reconnect) {
    clearTimeout(reconnect);
    reconnect = null;
  }
  backoff = BACKOFF_MIN;
  const previous = ws;
  ws = null;
  try {
    previous?.close();
  } catch {
    /* ignore */
  }
  for (const cb of statusCbs) cb(false);
  if (wsListeners.size > 0) ensureWs();
}

// 安卓 WebView 切后台会掐 WS:回前台 / 网络恢复时立刻补连,不等退避。
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && wsListeners.size > 0) {
      backoff = BACKOFF_MIN;
      ensureWs();
    }
  });
}
if (typeof window !== "undefined") {
  window.addEventListener("online", () => {
    if (wsListeners.size > 0) {
      backoff = BACKOFF_MIN;
      ensureWs();
    }
  });
}
