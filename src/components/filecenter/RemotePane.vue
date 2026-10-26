<script setup lang="ts">
import { errMsg } from "../../lib/err";
/**
 * 远程源浏览(经 iroh 隧道接入的 NAS/主机):像本机一样浏览、下载它的盘。
 * 自 FileCenter.vue 原样搬出;浏览态(当前路径/条目)是纯局部状态,下沉到本组件。
 * 父层点远程 chip → source/openTick 变化 → 本组件从根目录重新打开(与旧 pickRemote 行为一致)。
 */
import { ref, computed, watch, onMounted, onUnmounted } from "vue";
import { Server, ChevronRight, ChevronLeft, RefreshCw, Folder, ArrowDownWideNarrow, WifiOff, X } from "@lucide/vue";
import OrbitSpinner from "../icons/OrbitSpinner.vue";
import type { RemoteSource } from "../../features/interconnect/remoteSources";
import { fsList, fsDownload, joinPath, type FsEntry } from "../../features/collab/fsapi";
import { isTauri, fsfetch, listen, type FetchProgress } from "../../tauri";

const props = defineProps<{
  source: RemoteSource;
  /** 每次点远程 chip 自增:即便还是同一个源,也重新回到根目录(保持旧行为)。 */
  openTick: number;
}>();

const rcwd = ref(""); // 当前相对路径
const rentries = ref<FsEntry[]>([]);
const rloading = ref(false);
const rerr = ref("");
// 下载失败单独放,不能占用目录错误位 —— 否则一失败整份文件列表就被错误页替换掉。
const dlErr = ref("");
const rcrumbs = computed(() => rcwd.value.split("/").filter(Boolean));

function sortEntries(list: FsEntry[]): FsEntry[] {
  return [...list].sort((a, b) => {
    if (a.is_dir !== b.is_dir) return a.is_dir ? -1 : 1;
    return a.name.localeCompare(b.name, "zh");
  });
}

// 连点两个文件夹时,慢的那次不能把快的那次盖掉。
let listGen = 0;
async function openRemote(rel = "") {
  const gen = ++listGen;
  const prev = rcwd.value;
  rcwd.value = rel;
  rerr.value = "";
  if (rel !== prev) dlErr.value = "";
  rloading.value = true;
  try {
    const entries = sortEntries(await fsList(props.source, rel));
    if (gen !== listGen) return;
    rentries.value = entries;
  } catch (e) {
    if (gen !== listGen) return;
    rerr.value = errMsg(e);
    rentries.value = [];
  } finally {
    if (gen === listGen) rloading.value = false;
  }
}
function enterRemote(e: FsEntry) {
  if (e.is_dir) openRemote(joinPath(rcwd.value, e.name));
}
function remoteUp() {
  const parts = rcrumbs.value.slice(0, -1);
  openRemote(parts.join("/"));
}
function remoteCrumbTo(i: number) {
  openRemote(rcrumbs.value.slice(0, i + 1).join("/"));
}
// ── 下载:桌面走 Rust 流写磁盘(任意大小 + 断点续传 + 进度);浏览器端保留 blob 老路 ──
/** 在飞下载:文件名 → { dest(取消/进度键), pct(-1=未知总长) } */
const dl = ref<Record<string, { dest: string; pct: number }>>({});
let unProgress: (() => void) | null = null;

function entryRel(e: FsEntry): string {
  return joinPath(rcwd.value, e.name);
}
onMounted(async () => {
  if (!isTauri) return;
  unProgress = await listen<FetchProgress>("fsfetch:progress", (p) => {
    const hit = Object.entries(dl.value).find(([, st]) => st.dest === p.dest);
    if (!hit) return;
    const [rel, st] = hit;
    if (p.done) {
      const next = { ...dl.value };
      delete next[rel];
      dl.value = next;
      return;
    }
    dl.value = {
      ...dl.value,
      [rel]: { dest: st.dest, pct: p.total ? Math.floor((p.got / p.total) * 100) : -1 },
    };
  });
});
onUnmounted(() => unProgress?.());

async function downloadRemote(e: FsEntry) {
  if (e.is_dir) return;
  const rel = entryRel(e);
  if (isTauri) {
    const cur = dl.value[rel];
    if (cur) {
      // 再点一下 = 取消(保留断点,下次接着拉)。
      fsfetch.cancel(cur.dest).catch(() => {});
      return;
    }
    const { save } = await import("@tauri-apps/plugin-dialog");
    const dest = await save({ defaultPath: e.name, title: `保存「${e.name}」到…` });
    if (!dest) return;
    dl.value = { ...dl.value, [rel]: { dest, pct: 0 } };
    try {
      await fsfetch.start({ port: props.source.port, token: props.source.token, rel, dest, size: e.size });
    } catch (err) {
      const msg = errMsg(err);
      if (!msg.includes("取消")) dlErr.value = msg;
    } finally {
      // 只收自己这一单。同名文件在别的目录另起了下载时,不能把它的进度条一起清掉。
      if (dl.value[rel]?.dest === dest) {
        const next = { ...dl.value };
        delete next[rel];
        dl.value = next;
      }
    }
    return;
  }
  try {
    const blob = await fsDownload(props.source, rel);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = e.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  } catch (err) {
    dlErr.value = errMsg(err);
  }
}
function fmtRemoteSize(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1073741824) return `${(n / 1048576).toFixed(1)} MB`;
  return `${(n / 1073741824).toFixed(2)} GB`;
}

// 源变化 / 再次点 chip → 从根目录重新打开。
watch(
  () => [props.source.id, props.openTick] as const,
  () => openRemote(""),
  { immediate: true },
);
</script>

<template>
  <div class="fc-remote glass">
    <div class="rm-bar">
      <span class="rm-src"><Server :size="14" :stroke-width="1.8" /> {{ source.name || "远程源" }}</span>
      <div class="rm-crumb">
        <button class="rm-cr" @click="openRemote('')">根</button>
        <template v-for="(c, i) in rcrumbs" :key="i">
          <ChevronRight :size="12" class="rm-sep" />
          <button class="rm-cr" @click="remoteCrumbTo(i)">{{ c }}</button>
        </template>
      </div>
      <button class="rm-btn" :disabled="!rcwd" title="上一级" @click="remoteUp"><ChevronLeft :size="14" /> 上级</button>
      <button class="rm-btn" title="刷新" @click="openRemote(rcwd)"><RefreshCw :size="14" /></button>
    </div>

    <div v-if="dlErr" class="rm-dlerr">
      <WifiOff :size="14" />
      <span>{{ dlErr }}</span>
      <button class="rm-dlerr-x" @click="dlErr = ''"><X :size="12" /></button>
    </div>

    <div v-if="rloading" class="rm-state"><OrbitSpinner :size="18" /> 读取远程目录…</div>
    <div v-else-if="rerr" class="rm-state rm-err"><WifiOff :size="16" /> {{ rerr }}</div>
    <div v-else-if="!rentries.length" class="rm-state">这个目录是空的。</div>
    <div v-else class="rm-list">
      <div
        v-for="e in rentries"
        :key="e.name"
        class="rm-row"
        :class="{ dir: e.is_dir }"
        @dblclick="enterRemote(e)"
      >
        <span class="rm-ic"><Folder v-if="e.is_dir" :size="16" :stroke-width="1.8" /><Server v-else :size="15" :stroke-width="1.7" /></span>
        <span class="rm-name" @click="enterRemote(e)">{{ e.name }}</span>
        <span class="rm-sz">{{ e.is_dir ? "" : fmtRemoteSize(e.size) }}</span>
        <button v-if="!e.is_dir && dl[entryRel(e)]" class="rm-dl busy" title="点一下取消(断点保留,可续传)" @click.stop="downloadRemote(e)">
          <X :size="13" /> {{ dl[entryRel(e)].pct >= 0 ? dl[entryRel(e)].pct + "%" : "下载中…" }}
        </button>
        <button v-else-if="!e.is_dir" class="rm-dl" @click.stop="downloadRemote(e)"><ArrowDownWideNarrow :size="13" /> 下载</button>
        <button v-else class="rm-dl ghost" @click.stop="enterRemote(e)"><ChevronRight :size="13" /> 进入</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* ── 琉璃通用 ── */
.glass {
  background: color-mix(in srgb, var(--panel) 68%, transparent);
  -webkit-backdrop-filter: blur(22px) saturate(1.5);
  backdrop-filter: blur(22px) saturate(1.5);
  border: 1px solid var(--border-soft);
  border-radius: 16px;
}

/* ── 远程源浏览(NAS/主机的盘,经 iroh 隧道) ── */
.fc-remote { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; margin: 12px; padding: 0; overflow: hidden; }
.rm-bar { display: flex; align-items: center; gap: 10px; padding: 11px 14px; border-bottom: 1px solid var(--hairline); flex-wrap: wrap; }
.rm-src { display: inline-flex; align-items: center; gap: 6px; font-weight: 600; font-size: 13.5px; color: var(--ink); }
.rm-crumb { display: flex; align-items: center; gap: 3px; flex: 1; min-width: 0; overflow-x: auto; }
.rm-cr { border: none; background: none; color: var(--muted); cursor: pointer; font-size: 12.5px; padding: 3px 6px; border-radius: 6px; white-space: nowrap; }
.rm-cr:hover { color: var(--ink); background: var(--selection-bg); }
.rm-sep { color: var(--dim); flex: none; }
.rm-btn { display: inline-flex; align-items: center; gap: 4px; border: 1px solid var(--border); background: var(--panel); color: var(--text); cursor: pointer; font-size: 12px; padding: 5px 9px; border-radius: 8px; }
.rm-btn:hover:not(:disabled) { border-color: var(--primary); color: var(--ink); }
.rm-btn:disabled { opacity: .45; cursor: not-allowed; }
.rm-state { display: flex; align-items: center; justify-content: center; gap: 8px; padding: 40px; color: var(--muted); font-size: 13px; }
.rm-state.rm-err { color: var(--vermilion); }
.rm-dlerr {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 8px 12px 0;
  padding: 8px 10px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--vermilion) 10%, transparent);
  color: var(--vermilion);
  font-size: 12.5px;
}
.rm-dlerr span { flex: 1; min-width: 0; }
.rm-dlerr-x { border: none; background: none; color: inherit; cursor: pointer; display: inline-flex; }
.rm-list { flex: 1; overflow-y: auto; padding: 6px 8px; }
.rm-row { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 9px; cursor: default; }
.rm-row:hover { background: var(--selection-bg); }
.rm-row.dir { cursor: pointer; }
.rm-ic { flex: none; width: 24px; display: flex; align-items: center; justify-content: center; color: var(--muted); }
.rm-row.dir .rm-ic { color: var(--primary); }
.rm-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; color: var(--text); cursor: pointer; }
.rm-row.dir .rm-name { font-weight: 600; color: var(--ink); }
.rm-sz { flex: none; font-family: var(--mono); font-size: 11.5px; color: var(--muted); min-width: 68px; text-align: right; }
.rm-dl { flex: none; display: inline-flex; align-items: center; gap: 4px; border: 1px solid var(--border); background: var(--panel); color: var(--text); cursor: pointer; font-size: 11.5px; padding: 4px 9px; border-radius: 7px; }
.rm-dl:hover { border-color: var(--primary); color: var(--primary); }
/* 在飞下载:进度即按钮文本;hover 变红提示「点了会取消」 */
.rm-dl.busy { border-color: var(--primary); color: var(--primary); font-variant-numeric: tabular-nums; }
.rm-dl.busy:hover { border-color: #f87171; color: #f87171; }
.rm-dl.ghost { color: var(--muted); }
</style>
