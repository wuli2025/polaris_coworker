/**
 * 账号层 —— 「登录即看到我的电脑」。
 *
 *   邮箱 + 验证码 ──▶ 账号中心签身份断言
 *        └─▶ 用断言把这部手机登记进同账号设备网(mesh/enroll)── 拿到长期设备密钥 meshKey
 *              ├─ mesh/devices  → 「我的电脑」列表(在线状态来自各电脑 60s 一次的心跳)
 *              ├─ mesh/announce → 手机自己的心跳(台账上能看见这部手机)
 *              └─ mesh/assert   → 每次连电脑前换一张 5 分钟断言,交给电脑自己验
 *
 * 账号中心**不**签发连电脑用的会话:进不进得去由那台电脑自己决定(新设备首次会在电脑上弹窗)。
 * 设备密钥可在任意一台设备的台账上吊销 —— 丢手机不必改密码。
 */
import { ref, computed } from "vue";
import deploy from "../../../config/deploy.json";
import { deviceNodeId } from "./tunnel";

const ACCOUNT_KEY = "polaris.v2.account";
const DEVICE_KEY = "polaris.v2.deviceId";

export interface Account {
  authority: string;
  email: string;
  uid: string;
  username: string;
  displayName: string;
  meshKey: string;
  nodeId: string;
}

export interface Computer {
  nodeId: string;
  name: string;
  os: string;
  ver: string;
  online: boolean;
  lastSeen: number;
  firstSeen: number;
  revoked: boolean;
  /** 是不是这部手机自己(台账里有,但「我的电脑」列表不显示)。 */
  self: boolean;
}

function load(): Account | null {
  try {
    const v = JSON.parse(localStorage.getItem(ACCOUNT_KEY) ?? "null");
    return v && v.meshKey ? (v as Account) : null;
  } catch {
    return null;
  }
}

export const account = ref<Account | null>(load());
export const signedIn = computed(() => !!account.value);

function save(a: Account | null): void {
  account.value = a;
  if (a) localStorage.setItem(ACCOUNT_KEY, JSON.stringify(a));
  else localStorage.removeItem(ACCOUNT_KEY);
}

/** 账号中心地址:构建时取仓库 config/deploy.json,可被 VITE_AUTHORITY_URL 覆盖。 */
export function authorityUrl(): string {
  const env = (import.meta.env.VITE_AUTHORITY_URL as string | undefined) ?? "";
  return (env || deploy.accountAuthorityUrl || "").trim().replace(/\/+$/, "");
}

export function mobileOs(): "android" | "ios" {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) ? "ios" : "android";
}

/** 给电脑弹窗与设备台账看的名字:取 UA 里的机型,拿不到就是「我的手机」。 */
export function deviceName(): string {
  const ua = navigator.userAgent;
  const android = /Android[^;)]*;\s*([^;)]+?)(?:\s+Build|\))/.exec(ua);
  if (android?.[1] && !/^(wv|K)$/.test(android[1].trim())) return android[1].trim();
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua)) return "iPad";
  return "我的手机";
}

/**
 * 这部手机的设备 ID。优先用原生 iroh 隧道的 NodeId —— 电脑上的信任契约、台账、撤销都按它记,
 * 与「隧道那头是谁」天然一致;没有原生隧道(浏览器调试)时退回本地随机 ID。
 */
export async function ensureDeviceId(): Promise<string> {
  const cached = localStorage.getItem(DEVICE_KEY);
  const native = await deviceNodeId();
  if (native) {
    if (native !== cached) localStorage.setItem(DEVICE_KEY, native);
    return native;
  }
  if (cached) return cached;
  const id =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  localStorage.setItem(DEVICE_KEY, id);
  return id;
}

export class AccountError extends Error {
  status?: number;
  constructor(msg: string, status?: number) {
    super(msg);
    this.status = status;
  }
}

async function call<T>(path: string, body?: unknown, meshKey?: string): Promise<T> {
  const base = account.value?.authority || authorityUrl();
  if (!base) throw new AccountError("没有配置账号中心地址");
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (meshKey) headers.Authorization = `Bearer ${meshKey}`;
  let res: Response;
  try {
    res = await fetch(base + path, {
      method: body === undefined ? "GET" : "POST",
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new AccountError("连不上账号中心,请检查网络");
  }
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    throw new AccountError("账号中心返回了非 JSON");
  }
  if (!res.ok) {
    const error = (data as { error?: string } | null)?.error;
    // 设备密钥被吊销(在别的设备上把这部手机移出了)→ 本地也登出。账号中心对这两种情况
    // 回的是 400(collab mesh.rs resolve_key 的文案),只认 401 会让失效登录一直挂着。
    const revoked = res.status === 401 || /已被移出设备网|设备密钥无效/.test(error ?? "");
    if (meshKey && revoked) save(null);
    throw new AccountError(error ?? `账号中心请求失败(HTTP ${res.status})`, res.status);
  }
  return data as T;
}

function key(): string {
  const k = account.value?.meshKey;
  if (!k) throw new AccountError("还没有登录");
  return k;
}

/** 发登录验证码(新邮箱首次登录即注册,取决于账号中心是否开放注册)。 */
export async function sendCode(email: string): Promise<void> {
  await call("/api/account/send_code", { email: email.trim() });
}

/** 邮箱验证码登录,并把这部手机登记进设备网。 */
export async function loginWithCode(email: string, code: string): Promise<Account> {
  const r = await call<{
    uid: string;
    assertion: string;
    user: { username: string; displayName?: string; email?: string };
  }>("/api/account/login_code", { email: email.trim(), code: code.trim() });
  const nodeId = await ensureDeviceId();
  const e = await call<{ meshKey: string; uid: string; username: string }>("/api/mesh/enroll", {
    assertion: r.assertion,
    nodeId,
    name: deviceName(),
    os: mobileOs(),
    ver: (import.meta.env.VITE_APP_VERSION as string | undefined) ?? "2.0.0",
  });
  const a: Account = {
    authority: authorityUrl(),
    email: r.user.email ?? email.trim(),
    uid: e.uid || r.uid,
    username: e.username || r.user.username,
    displayName: r.user.displayName || r.user.username,
    meshKey: e.meshKey,
    nodeId,
  };
  save(a);
  return a;
}

/** 名下全部设备(含这部手机、含已移出的)。 */
export async function listDevices(): Promise<Computer[]> {
  const r = await call<{ devices: Computer[] }>("/api/mesh/devices", undefined, key());
  return r.devices ?? [];
}

/** 「我的电脑」:去掉手机自己、其它手机、已移出的,以及网页互联登记的虚拟节点
 *  (`web_*`,不是 iroh EndpointId,拿去开隧道必失败)。在线的排前面。 */
export async function listComputers(): Promise<Computer[]> {
  const all = await listDevices();
  return all
    .filter((d) => !d.self && !d.revoked && !d.nodeId.startsWith("web_")
      && !["android", "ios", "mobile", "web"].includes(d.os.toLowerCase()))
    .sort((a, b) => Number(b.online) - Number(a.online) || b.lastSeen - a.lastSeen);
}

/** 手机心跳:让台账上看得见这部手机最近在线。失败不打扰用户。 */
export async function heartbeat(): Promise<void> {
  try {
    await call("/api/mesh/announce", { name: deviceName(), os: mobileOs(), ver: "" }, key());
  } catch {
    /* 下次再报 */
  }
}

/** 换一张新的 5 分钟身份断言,用来进某台电脑的门。 */
export async function freshAssertion(): Promise<string> {
  const r = await call<{ assertion: string }>("/api/mesh/assert", {}, key());
  return r.assertion;
}

export async function renameDevice(nodeId: string, name: string): Promise<void> {
  await call("/api/mesh/rename", { nodeId, name }, key());
}

/** 把某台设备移出设备网(丢了的手机 / 不再用的电脑)。 */
export async function removeDevice(nodeId: string): Promise<void> {
  await call("/api/mesh/revoke", { nodeId }, key());
}

/** 退出登录:先在设备网里注销自己(尽力而为),再清本地。 */
export async function signOut(): Promise<void> {
  const a = account.value;
  if (a) {
    try {
      await removeDevice(a.nodeId);
    } catch {
      /* 断网也要能退出 */
    }
  }
  save(null);
}
