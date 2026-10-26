/**
 * 连接层 —— 点一下「我的电脑」里的某台,就连上它。
 *
 *   ① 起 iroh 隧道直连那台电脑的 NodeId(能打洞就 P2P,打不通自动走 relay 中继)
 *   ② 有这台电脑的旧会话 → 验一下还活着就直接用
 *   ③ 否则向账号中心换一张新断言 → 交给电脑自己验 → 拿到电脑签的会话 token
 *      · 这部手机第一次连这台电脑:电脑上会弹窗「允许 / 拒绝」,这里显示「请在电脑上点允许」
 *        并每 3 秒重试,对方一点允许就进来了
 *
 * 隧道是单端口独占,一次只连一台电脑;切换电脑 = 停旧隧道起新隧道。
 */
import { ref, computed } from "vue";
import { account, freshAssertion, deviceName, type Computer } from "./account";
import { startTunnel, stopTunnel, tunnelAvailable, tunnelState } from "./tunnel";
import { setConnection, getBase, NetError, parseJson, setOnUnauthorized } from "./net";

const SESSIONS_KEY = "polaris.v2.sessions";
const ACTIVE_KEY = "polaris.v2.active";

export type Phase = "idle" | "tunnel" | "auth" | "approval" | "ready" | "error";

export interface HostUser {
  id?: number;
  username: string;
  role: string;
  display_name?: string;
}

interface Session {
  token: string;
  user: HostUser | null;
}

export interface ActiveComputer {
  nodeId: string;
  name: string;
}

function loadSessions(): Record<string, Session> {
  try {
    return JSON.parse(localStorage.getItem(SESSIONS_KEY) ?? "{}") ?? {};
  } catch {
    return {};
  }
}
const sessions = loadSessions();
function saveSession(nodeId: string, s: Session | null): void {
  if (s) sessions[nodeId] = s;
  else delete sessions[nodeId];
  localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions));
}

function loadActive(): ActiveComputer | null {
  try {
    return JSON.parse(localStorage.getItem(ACTIVE_KEY) ?? "null");
  } catch {
    return null;
  }
}

/** 当前(或上次)选中的电脑。App 启动时据此自动重连。 */
export const active = ref<ActiveComputer | null>(loadActive());
export const phase = ref<Phase>("idle");
/** 出错 / 等待确认时给用户看的一句话。 */
export const phaseMessage = ref("");
export const hostUser = ref<HostUser | null>(null);
export const connected = computed(() => phase.value === "ready");

const APPROVAL_PREFIX = "approval_pending:";
const APPROVAL_WAIT_MS = 4.5 * 60_000; // 断言 5 分钟有效
const APPROVAL_POLL_MS = 3000;

/** 浏览器调试用:没有原生隧道时,直连这个地址(例如 http://192.168.1.10:8484)。 */
const DEV_HOST = ((import.meta.env.VITE_DEV_HOST as string | undefined) ?? "").replace(/\/+$/, "");

let attempt = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function health(b: string): Promise<boolean> {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 2500);
    const r = await fetch(b + "/api/health", { signal: ctl.signal });
    clearTimeout(t);
    return r.ok;
  } catch {
    return false;
  }
}

async function openTunnel(nodeId: string, my: number): Promise<string> {
  if (!(await tunnelAvailable())) {
    if (DEV_HOST && (await health(DEV_HOST))) return DEV_HOST;
    throw new NetError("这个环境不支持直连电脑(需要安装北极星 App)");
  }
  await stopTunnel();
  const local = await startTunnel(nodeId);
  if (!local) throw new NetError("建立连接失败,请稍后重试");
  // iroh 建链是异步的:relay 握手 + 打洞要几秒,打不通还会自动退到 relay 中继。最多等 ~20s。
  for (let i = 0; i < 20; i++) {
    if (my !== attempt) throw new NetError("已切换到别的电脑");
    const st = await tunnelState();
    if (st?.state === "connected" && (await health(local))) return local;
    if (st?.state === "stopped" && st.last_error) throw new NetError(`连不上这台电脑:${st.last_error}`);
    await sleep(1000);
  }
  throw new NetError("连不上这台电脑 —— 请确认它开着北极星并联网");
}

async function me(b: string, token: string): Promise<HostUser | null> {
  try {
    const r = await fetch(b + "/api/collab/me", { headers: { Authorization: `Bearer ${token}` } });
    return r.ok ? ((await r.json()) as HostUser) : null;
  } catch {
    return null;
  }
}

async function loginAssertion(b: string, my: number): Promise<Session> {
  const acc = account.value;
  if (!acc) throw new NetError("还没有登录账号");
  const deadline = Date.now() + APPROVAL_WAIT_MS;
  let assertion = await freshAssertion();
  for (;;) {
    if (my !== attempt) throw new NetError("已切换到别的电脑");
    const res = await fetch(b + "/api/collab/login_assertion", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ assertion, deviceId: acc.nodeId, deviceName: deviceName() }),
    }).catch(() => {
      throw new NetError("连接中断,请重试");
    });
    if (my !== attempt) throw new NetError("已取消连接");
    try {
      const r = await parseJson<{ token: string; user: HostUser }>(res);
      return { token: r.token, user: r.user };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const at = msg.indexOf(APPROVAL_PREFIX);
      if (at < 0) throw e;
      if (Date.now() > deadline) throw new NetError("电脑那边一直没有点「允许」,请到电脑上确认后重试");
      phase.value = "approval";
      phaseMessage.value = msg.slice(at + APPROVAL_PREFIX.length);
      await sleep(APPROVAL_POLL_MS);
      // 断言快过期就换一张,别让用户点完允许还因为断言过期而失败。
      if (deadline - Date.now() < 60_000) assertion = await freshAssertion();
    }
  }
}

/** 连上一台电脑(切换 / 首次 / 重连通用)。返回是否成功;失败原因在 phaseMessage。 */
export async function connectTo(c: Pick<Computer, "nodeId" | "name">): Promise<boolean> {
  const my = ++attempt;
  active.value = { nodeId: c.nodeId, name: c.name };
  localStorage.setItem(ACTIVE_KEY, JSON.stringify(active.value));
  hostUser.value = null;
  phase.value = "tunnel";
  phaseMessage.value = "正在连接…";
  try {
    const b = await openTunnel(c.nodeId, my);
    if (my !== attempt) return false;
    phase.value = "auth";
    const cached = sessions[c.nodeId];
    let s: Session | null = null;
    if (cached?.token) {
      const u = await me(b, cached.token);
      if (my !== attempt) return false;
      if (u) s = { token: cached.token, user: u };
    }
    if (!s) {
      s = await loginAssertion(b, my);
      if (my !== attempt) return false;
      saveSession(c.nodeId, s);
    }
    if (my !== attempt) return false;
    setConnection(b, s.token);
    hostUser.value = s.user;
    phase.value = "ready";
    phaseMessage.value = "";
    return true;
  } catch (e) {
    if (my !== attempt) return false;
    phase.value = "error";
    phaseMessage.value = e instanceof Error ? e.message : String(e);
    return false;
  }
}

/** 断开(退出登录 / 移除这台电脑时)。 */
export async function disconnect(forget = false): Promise<void> {
  attempt++;
  if (forget && active.value) saveSession(active.value.nodeId, null);
  setConnection("", "");
  await stopTunnel();
  phase.value = "idle";
  phaseMessage.value = "";
  hostUser.value = null;
  if (forget) {
    active.value = null;
    localStorage.removeItem(ACTIVE_KEY);
  }
}

/** 清掉所有电脑的会话(退出账号时)。 */
export function forgetAllSessions(): void {
  for (const k of Object.keys(sessions)) delete sessions[k];
  localStorage.removeItem(SESSIONS_KEY);
}

// 电脑那边撤销了这部手机 / 会话过期:丢掉这台的旧会话,用新断言重连一次。
let healing = false;
setOnUnauthorized(() => {
  const a = active.value;
  if (!a || healing || !getBase()) return;
  healing = true;
  saveSession(a.nodeId, null);
  void connectTo(a).finally(() => {
    healing = false;
  });
});
