<script setup lang="ts">
// 新设备接入弹窗确认：同账号的手机/电脑第一次连本机时，后端把它挂成待确认请求，
// 这里弹出「允许 / 拒绝」。允许 = 全权接入（不再有 24 小时冷静期）；拒绝 = 移出信任列表。
// 来源两条：后端事件（窗口在托盘里时由后端把窗口叫出来）+ 前台轮询兜底。
import { computed, onMounted, onUnmounted, ref } from "vue";
import { Smartphone, Monitor, X } from "@lucide/vue";
import { invoke, isTauri, listen } from "../tauri";
import { usePolling } from "../composables/usePolling";

interface Pending {
  nodeId: string;
  uid: string;
  who: string;
  deviceName: string;
  requestedAt: number;
}

const queue = ref<Pending[]>([]);
const busy = ref(false);
const err = ref("");
const current = computed(() => queue.value[0] ?? null);

const looksMobile = computed(() =>
  /iphone|ipad|android|手机|phone|mobile/i.test(current.value?.deviceName ?? ""),
);
const ago = computed(() => {
  if (!current.value) return "";
  const s = Math.max(0, Math.floor(Date.now() / 1000) - current.value.requestedAt);
  return s < 60 ? "刚刚" : `${Math.floor(s / 60)} 分钟前`;
});

// 点了「稍后」的请求本次不再弹（后端 10 分钟后自然作废；对方重新敲门会是一条新请求）。
const snoozed = new Set<string>();
function snooze() {
  const p = queue.value.shift();
  if (p) snoozed.add(`${p.nodeId}@${p.requestedAt}`);
}

function merge(list: Pending[]) {
  list = list.filter((x) => !snoozed.has(`${x.nodeId}@${x.requestedAt}`));
  // 以后端为准，但保持已有顺序，避免用户正看着的那条被换掉。
  const keep = queue.value.filter((p) => list.some((x) => x.nodeId === p.nodeId));
  const add = list.filter((x) => !keep.some((p) => p.nodeId === x.nodeId));
  queue.value = [...keep, ...add];
}

async function refresh() {
  const r = await invoke<{ pending: Pending[] }>("device_approvals_pending");
  merge(r.pending ?? []);
}

async function decide(allow: boolean) {
  const p = current.value;
  if (!p || busy.value) return;
  busy.value = true;
  err.value = "";
  try {
    await invoke("device_approval_decide", { nodeId: p.nodeId, allow });
    queue.value = queue.value.filter((x) => x.nodeId !== p.nodeId);
  } catch (e) {
    err.value = String(e);
    // 请求过期等：刷新一次，过期的会自然消失。
    await refresh().catch(() => {});
  } finally {
    busy.value = false;
  }
}

const poll = usePolling(refresh, 3000);
let unlisten: (() => void) | null = null;

onMounted(async () => {
  if (!isTauri) return;
  poll.start();
  unlisten = await listen<Pending>("device-approval-request", (p) => merge([...queue.value, p]));
});
onUnmounted(() => unlisten?.());
</script>

<template>
  <Transition name="dap-fade">
    <div v-if="current" class="dap-mask">
      <Transition name="dap-pop" appear>
        <div class="dap-card" role="alertdialog" aria-labelledby="dap-title">
          <button class="dap-x" title="稍后再说（请求 10 分钟后自动作废）" @click="snooze">
            <X :size="16" :stroke-width="2" />
          </button>

          <div class="dap-badge">
            <Smartphone v-if="looksMobile" :size="24" :stroke-width="1.6" />
            <Monitor v-else :size="24" :stroke-width="1.6" />
          </div>

          <div id="dap-title" class="dap-title">新设备请求连接这台电脑</div>
          <div class="dap-device">{{ current.deviceName || "未命名设备" }}</div>
          <p class="dap-desc">
            账号「{{ current.who }}」· {{ ago }}<br />
            允许后，它可以读写本机共享的文件并远程执行任务。<br />
            如果不是你本人在操作，请点「拒绝」。
          </p>
          <p v-if="err" class="dap-desc err">{{ err }}</p>

          <div class="dap-actions">
            <button class="dap-deny" :disabled="busy" @click="decide(false)">拒绝</button>
            <button class="dap-allow" :disabled="busy" @click="decide(true)">允许</button>
          </div>
          <div v-if="queue.length > 1" class="dap-more">还有 {{ queue.length - 1 }} 台设备在等待</div>
        </div>
      </Transition>
    </div>
  </Transition>
</template>

<style scoped>
.dap-mask {
  position: fixed;
  inset: 0;
  z-index: 320;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(20, 18, 14, 0.24);
  backdrop-filter: blur(2px);
}
.dap-card {
  position: relative;
  width: 352px;
  max-width: calc(100vw - 40px);
  padding: 26px 24px 18px;
  background: var(--panel);
  border: 1px solid var(--border-soft);
  border-radius: 18px;
  box-shadow: var(--shadow-lg);
  text-align: center;
}
.dap-x {
  position: absolute;
  top: 10px;
  right: 10px;
  width: 28px;
  height: 28px;
  border: none;
  background: transparent;
  color: var(--muted);
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.dap-x:hover {
  background: var(--bg-soft);
  color: var(--text);
}
.dap-badge {
  width: 54px;
  height: 54px;
  margin: 2px auto 14px;
  border-radius: 16px;
  background: var(--primary-soft);
  color: var(--primary);
  display: flex;
  align-items: center;
  justify-content: center;
}
.dap-title {
  font-family: var(--serif);
  font-size: 16.5px;
  font-weight: 600;
  color: var(--text);
}
.dap-device {
  margin-top: 6px;
  font-size: 14px;
  font-weight: 600;
  color: var(--primary);
  word-break: break-all;
}
.dap-desc {
  margin: 10px 0 0;
  font-size: 12.5px;
  color: var(--muted);
  line-height: 1.7;
}
.dap-desc.err {
  color: var(--vermilion);
}
.dap-actions {
  margin-top: 18px;
  display: flex;
  gap: 10px;
}
.dap-actions button {
  flex: 1;
  padding: 11px 0;
  border-radius: 11px;
  font-size: 13.5px;
  font-weight: 600;
  letter-spacing: 1px;
  transition: background 0.15s, transform 0.1s;
}
.dap-actions button:active:not(:disabled) {
  transform: scale(0.99);
}
.dap-actions button:disabled {
  opacity: 0.7;
}
.dap-deny {
  border: 1px solid var(--border-soft);
  background: transparent;
  color: var(--text);
}
.dap-deny:hover:not(:disabled) {
  background: var(--bg-soft);
}
.dap-allow {
  border: none;
  background: var(--btn-solid-bg);
  color: var(--btn-solid-text);
}
.dap-allow:hover:not(:disabled) {
  background: var(--primary);
}
.dap-more {
  margin-top: 10px;
  font-size: 12px;
  color: var(--muted);
}
.dap-fade-enter-active,
.dap-fade-leave-active {
  transition: opacity 0.22s ease;
}
.dap-fade-enter-from,
.dap-fade-leave-to {
  opacity: 0;
}
.dap-pop-enter-active {
  transition: opacity 0.26s ease, transform 0.26s cubic-bezier(0.2, 0.8, 0.2, 1);
}
.dap-pop-enter-from {
  opacity: 0;
  transform: translateY(10px) scale(0.96);
}
</style>
