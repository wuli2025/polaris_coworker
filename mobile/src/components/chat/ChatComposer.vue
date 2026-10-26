<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { connected, active } from '../../core/connect';
import { invoke, upload } from '../../core/net';
import { VoiceRecorder, MAX_SECONDS } from '../../core/recorder';
import { busy, sendMessage, saveDraft, stopRun, wsOnline, type ChatSession } from '../../features/chat';
import { chosenProviderId, chosenSkillIds, deepWork, providers, loadProviders, loadSkills } from '../../features/pickers';
import { baseName } from '../../features/artifacts';
import { errorText, toast } from '../../features/feedback';
import ModelSheet from '../ModelSheet.vue';
import SkillSheet from '../SkillSheet.vue';
import Ico from '../Ico.vue';
const props = defineProps<{ session: ChatSession }>();
const emit = defineEmits<{ sent: [] }>();
const input = ref<HTMLTextAreaElement>(), fileInput = ref<HTMLInputElement>();
const modelOpen = ref(false), skillOpen = ref(false), uploading = ref(false), localError = ref('');
const recState = ref<'idle' | 'starting' | 'recording' | 'transcribing'>('idle');
const seconds = ref(0), voiceSupported = ref(true), cancelGesture = ref(false);
const disabled = computed(() => !connected.value || props.session.host !== active.value?.nodeId || busy(props.session) || props.session.state === 'unknown');
const modelName = computed(() => chosenProviderId.value === 'auto' ? '自动模型' : providers.value.find(p => p.id === chosenProviderId.value)?.name || '已选模型');
const recorder = new VoiceRecorder(); let timer: ReturnType<typeof setInterval> | undefined;
let alive = true, generation = 0, pressY = 0, pressing = false;
async function grow() { await nextTick(); if (input.value) { input.value.style.height = 'auto'; input.value.style.height = Math.min(140, input.value.scrollHeight) + 'px'; } }
watch(() => [props.session.draft, props.session.attachments.length], () => { saveDraft(props.session); void grow(); });
async function send() {
  if (disabled.value || uploading.value || recState.value !== 'idle') return;
  const ok = await sendMessage(props.session, { providerId: chosenProviderId.value, skillIds: [...chosenSkillIds.value], workMode: deepWork.value ? 'work' : 'fast' });
  if (ok) { emit('sent'); void grow(); }
}
async function filesChanged(e: Event) {
  const target = e.target as HTMLInputElement, files = Array.from(target.files ?? []); target.value = '';
  if (!files.length || disabled.value || uploading.value) return;
  const host = active.value?.nodeId, s = props.session;
  uploading.value = true; localError.value = '';
  try { const result = await upload(files); if (alive && host === active.value?.nodeId && connected.value) { s.attachments.push(...result.map(f => f.path)); saveDraft(s); } }
  catch (e) { if (alive) localError.value = errorText(e); }
  finally { uploading.value = false; }
}
function clearTimer() { if (timer) clearInterval(timer); timer = undefined; }
function abortRecording() {
  pressing = false; generation++; clearTimer(); recorder.cancel(); recState.value = 'idle'; cancelGesture.value = false;
}
async function startRecording() {
  if (disabled.value || uploading.value || recState.value !== 'idle') return;
  const gen = ++generation; recState.value = 'starting'; localError.value = '';
  try {
    await recorder.start();
    if (!alive) { recorder.cancel(); return; }
    if (gen !== generation) return;
    recState.value = 'recording'; seconds.value = 0;
    timer = setInterval(() => { seconds.value = Math.floor(recorder.elapsed); if (recorder.elapsed >= MAX_SECONDS) void finishRecording(); }, 100);
  } catch (e) { recorder.cancel(); if (alive && gen === generation) { localError.value = errorText(e); recState.value = 'idle'; } }
}
function micDown(e: PointerEvent) {
  if (disabled.value || recState.value !== 'idle') return;
  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); pressY = e.clientY; pressing = true; cancelGesture.value = false; void startRecording();
}
function micMove(e: PointerEvent) { if (pressing) cancelGesture.value = pressY - e.clientY > 80; }
function micUp() {
  if (!pressing) return; pressing = false;
  if (cancelGesture.value || recState.value === 'starting') { abortRecording(); return; }
  void finishRecording();
}
async function finishRecording() {
  if (recState.value !== 'recording') return;
  clearTimer(); pressing = false; recState.value = 'transcribing';
  const gen = generation, host = active.value?.nodeId, s = props.session;
  try {
    const out = await recorder.stop(); if (!out) { toast('录音太短，请再说一次'); return; }
    if (gen !== generation || host !== active.value?.nodeId || !connected.value) return;
    const r = await invoke<{ text?: string; raw?: string }>('voice_transcribe_audio', { audio: out.base64, format: 'wav' });
    if (!alive || gen !== generation || host !== active.value?.nodeId) return;
    const text = (r.text || r.raw || '').trim();
    if (!text) { toast('没有听清，请再试一次'); return; }
    s.draft = s.draft ? `${s.draft.trimEnd()} ${text}` : text; saveDraft(s); await grow(); input.value?.focus();
  } catch (e) { if (alive && gen === generation) localError.value = errorText(e); }
  finally { if (gen === generation) recState.value = 'idle'; }
}
function hidden() { if (document.hidden) abortRecording(); }
watch(connected, value => { if (!value) { modelOpen.value = skillOpen.value = false; abortRecording(); } });
onMounted(() => {
  void grow(); void loadProviders(); void loadSkills();
  // Same capability probe as legacy: empty WAV request distinguishes unsupported hosts.
  if (connected.value) void invoke('voice_transcribe_audio', { audio: '', format: 'wav' }).catch(e => { if (/不支持|未知命令/.test(errorText(e))) voiceSupported.value = false; });
  document.addEventListener('visibilitychange', hidden);
});
onBeforeUnmount(() => { alive = false; saveDraft(props.session); abortRecording(); document.removeEventListener('visibilitychange', hidden); });
</script>
<template><div class="composer-wrap"><p v-if="localError" class="error-box" role="alert">{{ localError }}<button aria-label="关闭错误提示" @click="localError = ''">关闭</button></p><div v-if="recState !== 'idle'" class="recording" role="status"><Ico name="mic" /><span class="grow">{{ recState === 'starting' ? '正在打开麦克风…' : recState === 'transcribing' ? '正在转写，完成后可编辑' : cancelGesture ? '松开取消' : `录音中 ${seconds}s / ${MAX_SECONDS}s · 上滑取消` }}</span><button v-if="recState === 'recording'" @click="finishRecording">完成</button><button @click="abortRecording">取消</button></div><div class="composer"><div v-if="session.attachments.length" class="attachment-list"><span v-for="(path, i) in session.attachments" :key="`${path}-${i}`" class="attachment"><Ico name="clip" :size="14" /><span class="ellipsis">{{ baseName(path) }}</span><button class="icon-btn" :disabled="busy(session)" :aria-label="`移除附件 ${baseName(path)}`" @click="session.attachments.splice(i, 1)"><Ico name="close" :size="15" /></button></span></div><label class="sr-only" for="message-input">发送给北极星</label><textarea id="message-input" ref="input" v-model="session.draft" rows="1" placeholder="告诉北极星，你想做什么…" :disabled="busy(session) || recState !== 'idle'" @keydown.enter="($event.ctrlKey || $event.metaKey) && !$event.isComposing && ( $event.preventDefault(), send() )" /><div class="composer-options"><button :disabled="disabled" @click="modelOpen = true">{{ modelName }}<Ico name="chevron" :size="14" /></button><button :disabled="disabled" @click="skillOpen = true">技能{{ chosenSkillIds.length ? ` ${chosenSkillIds.length}` : '' }}<Ico name="chevron" :size="14" /></button><button :disabled="disabled" :class="{ chosen: deepWork }" :aria-pressed="deepWork" @click="deepWork = !deepWork">深度工作</button></div><div class="row composer-actions"><input ref="fileInput" class="sr-only" type="file" multiple tabindex="-1" @change="filesChanged" /><button class="icon-btn" :disabled="disabled || uploading || recState !== 'idle'" aria-label="上传附件" @click="fileInput?.click()"><span v-if="uploading" class="spinner" /><Ico v-else name="plus" :size="24" /></button><button v-if="voiceSupported" class="icon-btn mic" :disabled="disabled || uploading || recState === 'transcribing'" aria-label="按住语音输入，上滑取消" @pointerdown.prevent="micDown" @pointermove="micMove" @pointerup="micUp" @pointercancel="abortRecording" @click="($event.detail === 0) && (recState === 'recording' ? finishRecording() : startRecording())"><Ico name="mic" :size="22" /></button><span class="grow caption muted">{{ uploading ? '附件上传中…' : '在电脑上执行' }}</span><button v-if="busy(session) || (session.state === 'unknown' && session.reqId)" class="send stop" :disabled="session.state === 'stopping' || !connected" aria-label="停止任务" @click="stopRun(session)"><span v-if="session.state === 'stopping'" class="spinner" /><Ico v-else name="stop" :size="23" /></button><button v-else class="send" :disabled="disabled || !wsOnline || !session.draft.trim() || uploading || recState !== 'idle'" aria-label="发送消息" @click="send"><Ico name="send" :size="23" /></button></div></div><ModelSheet :open="modelOpen" @close="modelOpen = false" /><SkillSheet :open="skillOpen" @close="skillOpen = false" /></div></template>
<style scoped>.composer-wrap { flex-shrink: 0; padding: 8px 12px max(10px, calc(var(--p-safe-bottom) - var(--p-keyboard))); }.composer { padding: 12px 10px 6px; border: 1px solid var(--p-line); background: var(--p-surface); border-radius: 24px; box-shadow: var(--p-shadow-card); }.composer textarea { width: 100%; min-height: 48px; max-height: 140px; background: transparent; border: 0; padding: 4px 6px 8px; line-height: 26px; border-radius: 0; display: block; }.composer-options { display: flex; align-items: center; overflow-x: auto; gap: 2px; }.composer-options button { font-size: 12px; padding: 8px; color: var(--p-muted); display: flex; align-items: center; gap: 4px; white-space: nowrap; }.composer-options .chosen { color: var(--p-brand); background: var(--p-brand-soft); }.composer-actions { gap: 2px; }.send { width: 44px; height: 44px; border-radius: 50%; background: var(--p-brand); color: var(--p-on-brand); padding: 0; display: grid; place-items: center; }.stop { background: var(--p-text); color: var(--p-surface); }.mic { touch-action: none; user-select: none; }.attachment-list { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 8px; }.attachment { max-width: 220px; display: inline-flex; gap: 4px; align-items: center; background: var(--p-surface-secondary); padding-left: 10px; border-radius: 10px; font-size: 12px; flex-shrink: 0; }.attachment .icon-btn { width: 44px; }.recording { display: flex; align-items: center; gap: 8px; font-size: 12px; padding: 8px 12px; border-radius: 14px; background: var(--p-brand-soft); color: var(--p-brand); margin-bottom: 8px; }.recording button { padding: 4px; font-size: 12px; flex-shrink: 0; }.error-box { margin-bottom: 8px; max-height: 100px; overflow: auto; }</style>
