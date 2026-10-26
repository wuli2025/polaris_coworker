<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { fileFetch, fileUrl } from '../core/net';
import { active, connected } from '../core/connect';
import { previewPath, closePreview, baseName, fileKind } from '../features/artifacts';
import { errorText, toast } from '../features/feedback';
import { registerBack } from '../features/navigation';
import MarkdownBody from './chat/MarkdownBody.vue';
import Ico from './Ico.vue';
const name = computed(() => baseName(previewPath.value ?? ''));
const kind = computed(() => fileKind(previewPath.value ?? ''));
const url = computed(() => previewPath.value ? fileUrl(previewPath.value) : '');
const text = ref(''), loading = ref(false), error = ref(''), truncated = ref(false), scale = ref(1);
const pan = ref({ x: 0, y: 0 });
const panel = ref<HTMLElement>();
let controller: AbortController | undefined, unregister: (() => void) | undefined;
let generation = 0;
let points = new Map<number, { x: number; y: number }>(), distance = 0;
async function responseError(res: Response) {
  const raw = await res.text();
  try { const j = JSON.parse(raw); if (j.error) return String(j.error); } catch { /* plain text */ }
  return raw.slice(0, 300) || ({ 401: '登录已过期，请重新连接电脑', 403: '电脑拒绝访问这个文件', 404: '文件不存在，可能已被移动或删除' }[res.status] ?? `读取失败（HTTP ${res.status}）`);
}
async function load() {
  controller?.abort(); controller = new AbortController();
  const ctl = controller, gen = ++generation, p = previewPath.value;
  text.value = ''; error.value = ''; truncated.value = false; loading.value = false;
  scale.value = 1; pan.value = { x: 0, y: 0 }; points.clear();
  if (!p || !['html', 'text', 'md'].includes(kind.value)) return;
  loading.value = true;
  try {
    const res = await fileFetch(p, ctl.signal);
    if (!res.ok) throw new Error(await responseError(res));
    const limit = kind.value === 'html' ? 4 * 1024 * 1024 : 512 * 1024;
    // Stop reading once the preview budget is reached, instead of downloading then slicing.
    const reader = res.body?.getReader();
    let raw = '', bytes = 0, cut = false;
    if (reader) {
      const decoder = new TextDecoder();
      for (;;) {
        const chunk = await reader.read(); if (chunk.done) break;
        const remaining = limit - bytes;
        if (chunk.value.byteLength > remaining) { raw += decoder.decode(chunk.value.subarray(0, remaining), { stream: true }); cut = true; await reader.cancel(); break; }
        bytes += chunk.value.byteLength; raw += decoder.decode(chunk.value, { stream: true });
      }
      raw += decoder.decode();
    } else {
      const full = await res.text(); raw = full.slice(0, limit); cut = full.length > limit;
    }
    if (gen !== generation || ctl.signal.aborted) return;
    if (kind.value === 'html' && cut) throw new Error('网页文件超过 4 MB，请用浏览器打开');
    text.value = raw; truncated.value = cut;
  } catch (e) { if (gen === generation && !ctl.signal.aborted) error.value = errorText(e); }
  finally { if (gen === generation) loading.value = false; }
}
watch(previewPath, async p => {
  unregister?.(); unregister = p ? registerBack(closePreview) : undefined; void load();
  if (p) { await nextTick(); panel.value?.focus(); }
}, { immediate: true });
watch(() => active.value?.nodeId, closePreview);
watch(connected, ready => { if (!ready) closePreview(); });
onBeforeUnmount(() => { generation++; controller?.abort(); unregister?.(); });
function mediaFailed() { error.value = '文件加载失败，请检查电脑连接、访问权限或文件是否仍然存在'; }
function openExternal() { if (url.value && connected.value) window.open(url.value, '_blank', 'noopener,noreferrer'); else toast('请先重新连接电脑'); }
function pointerDown(e: PointerEvent) { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); points.set(e.pointerId, { x: e.clientX, y: e.clientY }); distance = 0; }
function pointerMove(e: PointerEvent) {
  const previous = points.get(e.pointerId); if (!previous) return;
  points.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (points.size === 2) {
    const [a, b] = [...points.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (distance > 0) scale.value = Math.max(1, Math.min(5, scale.value * d / distance)); distance = d;
  } else if (scale.value > 1) pan.value = { x: pan.value.x + e.clientX - previous.x, y: pan.value.y + e.clientY - previous.y };
}
function pointerUp(e: PointerEvent) { points.delete(e.pointerId); distance = 0; }
function zoom(amount: number) { scale.value = Math.max(1, Math.min(5, scale.value + amount)); if (scale.value === 1) pan.value = { x: 0, y: 0 }; }
function keydown(e: KeyboardEvent) {
  if (e.key === 'Escape') { e.stopPropagation(); closePreview(); }
  if (e.key !== 'Tab') return;
  const controls = Array.from(panel.value?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],[tabindex="0"],video,audio,iframe') ?? []);
  const first = controls[0], last = controls[controls.length - 1];
  if (!first) { e.preventDefault(); return; }
  if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.value)) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && (document.activeElement === last || document.activeElement === panel.value)) { e.preventDefault(); first.focus(); }
}
// Opaque sandbox origin; CSP blocks network and forms in generated HTML, but allows inline visual scripts.
const doc = computed(() => `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'"><meta name="viewport" content="width=device-width,initial-scale=1">${text.value}`);
</script>
<template><Teleport to="body"><section v-if="previewPath" ref="panel" class="preview" role="dialog" aria-modal="true" tabindex="-1" :aria-label="`预览 ${name}`" @keydown="keydown"><header class="page-header"><button class="icon-btn" aria-label="关闭预览" autofocus @click="closePreview"><Ico name="close" /></button><h2 class="ellipsis">{{ name }}</h2><button class="icon-btn" aria-label="用浏览器打开文件" @click="openExternal"><Ico name="external" /></button></header><div class="preview-body"><div v-if="error" class="empty"><Ico name="info" :size="36" /><h2>暂时无法预览</h2><p role="alert">{{ error }}</p><button class="btn secondary" @click="load">重新加载</button></div><div v-else-if="loading" class="empty"><span class="spinner" /><p>正在读取文件…</p></div><iframe v-else-if="kind === 'html'" :srcdoc="doc" sandbox="allow-scripts" referrerpolicy="no-referrer" :title="name" /><div v-else-if="kind === 'image'" class="image-stage" @pointerdown="pointerDown" @pointermove="pointerMove" @pointerup="pointerUp" @pointercancel="pointerUp" @dblclick="scale > 1 ? (scale = 1, pan = { x: 0, y: 0 }) : zoom(1)"><img :src="url" :alt="name" draggable="false" :style="{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})` }" @error="mediaFailed" /></div><div v-else-if="kind === 'video' || kind === 'audio'" class="media-stage"><video v-if="kind === 'video'" :src="url" controls playsinline preload="metadata" @error="mediaFailed" /><template v-else><span class="symbol"><Ico name="mic" :size="36" /></span><h2>{{ name }}</h2><audio :src="url" controls preload="metadata" @error="mediaFailed" /></template></div><div v-else-if="kind === 'md' || kind === 'text'" class="text-stage"><MarkdownBody v-if="kind === 'md'" :text="text" /><pre v-else>{{ text }}</pre><p v-if="truncated" class="notice">仅预览前 512 KB，用浏览器打开可查看完整文件。</p></div><div v-else class="empty"><span class="symbol"><Ico name="doc" :size="32" /></span><h2>请在浏览器中打开</h2><p>此文件格式暂不支持在 App 内预览。</p><button class="btn" @click="openExternal">用浏览器打开</button></div></div><footer class="preview-footer"><div v-if="kind === 'image'" class="row zoom"><button class="icon-btn" aria-label="缩小图片" :disabled="scale <= 1" @click="zoom(-.5)"><Ico name="minus" /></button><span class="caption">{{ Math.round(scale * 100) }}%</span><button class="icon-btn" aria-label="放大图片" :disabled="scale >= 5" @click="zoom(.5)"><Ico name="plus" /></button></div><p class="caption muted">文件保存在电脑上 · {{ kind === 'image' ? '双指缩放，拖动查看' : '远程预览' }}</p></footer></section></Teleport></template>
<style scoped>.preview { position: fixed; inset: 0; z-index: 200; background: var(--p-bg); padding-top: var(--p-safe-top); display: flex; flex-direction: column; }.preview header { border-bottom: 1px solid var(--p-line); background: var(--p-surface); }.preview h2 { font-size: 16px; }.preview-body { flex: 1; min-height: 0; display: flex; flex-direction: column; overflow: auto; }.preview iframe { flex: 1; width: 100%; border: 0; background: white; }.image-stage { flex: 1; min-height: 0; overflow: hidden; touch-action: none; display: flex; align-items: center; justify-content: center; }.image-stage img { max-width: 100%; max-height: 100%; object-fit: contain; user-select: none; }.media-stage { flex: 1; display: flex; align-items: center; justify-content: center; flex-direction: column; gap: 20px; padding: 16px; }video { width: 100%; max-height: 100%; }audio { max-width: 100%; width: 360px; }.text-stage { padding: 20px; overflow: auto; }.text-stage pre { white-space: pre-wrap; overflow-wrap: anywhere; font: var(--p-type-code); }.preview-footer { padding: 6px 16px calc(12px + var(--p-safe-bottom)); background: var(--p-surface); border-top: 1px solid var(--p-line); text-align: center; }.zoom { justify-content: center; }.zoom span { min-width: 44px; }</style>
