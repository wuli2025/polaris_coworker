<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { active, connected } from '../core/connect';
import { onKeyboard } from '../core/viewport';
import { currentSession, busy, loadMessages, type Bubble } from '../features/chat';
import { back, push } from '../features/navigation';
import ChatComposer from '../components/chat/ChatComposer.vue';
import MessageBubble from '../components/chat/MessageBubble.vue';
import TaskTimelineCard from '../components/task/TaskTimelineCard.vue';
import ConnectionBanner from '../components/ConnectionBanner.vue';
import Ico from '../components/Ico.vue';
const scroll = ref<HTMLElement>(), following = ref(true), newContent = ref(false);
const items = computed(() => {
  const result: Array<{ type: 'message'; message: Bubble; key: number } | { type: 'tools'; steps: Bubble[]; key: number }> = [];
  for (const [i, m] of (currentSession.value?.messages ?? []).entries()) {
    const last = result[result.length - 1];
    if (m.role === 'tool') {
      if (last?.type === 'tools') last.steps.push(m); else result.push({ type: 'tools', steps: [m], key: i });
    } else result.push({ type: 'message', message: m, key: i });
  }
  return result;
});
function scrolled() {
  const el = scroll.value; if (!el) return;
  following.value = el.scrollHeight - el.clientHeight - el.scrollTop < 100;
  if (following.value) newContent.value = false;
}
async function toBottom(force = false) {
  if (!following.value && !force) { newContent.value = true; return; }
  await nextTick(); if (scroll.value) scroll.value.scrollTop = scroll.value.scrollHeight;
  following.value = true; newContent.value = false;
}
const lastMessage = computed(() => { const ms = currentSession.value?.messages; return ms?.[ms.length - 1]; });
watch(() => [currentSession.value?.messages.length, lastMessage.value?.text, lastMessage.value?.artifacts?.length, currentSession.value?.state], () => void toBottom());
let offKeyboard: (() => void) | undefined;
onMounted(() => { void toBottom(true); offKeyboard = onKeyboard(() => void toBottom()); });
onBeforeUnmount(() => offKeyboard?.());
</script>
<template><section v-if="currentSession" class="page chat-page"><header class="page-header"><button class="icon-btn" aria-label="返回任务列表" @click="back"><Ico name="back" /></button><h2 class="ellipsis">{{ currentSession.title }}</h2><button v-if="active" class="icon-btn" aria-label="远程画面" @click="push({ name: 'remote', computer: active })"><Ico name="monitor" /></button></header><div class="environment"><Ico name="monitor" :size="14" /><span class="ellipsis">{{ active?.name }}{{ currentSession.project ? ` · ${currentSession.project}` : '' }}</span><span class="dot" :class="{ success: connected }" /></div><ConnectionBanner /><div ref="scroll" class="scroll messages" @scroll.passive="scrolled"><div v-if="currentSession.loading" class="loading caption muted"><span class="spinner" />正在同步会话…</div><div v-if="!items.length && !currentSession.loading" class="empty chat-welcome"><span class="symbol"><Ico name="star" :size="34" /></span><h1>今天，想完成什么？</h1><p>整理资料、分析文件，或把一个想法变成作品。</p><div class="suggestions"><button @click="currentSession.draft = '帮我整理一份清晰的工作计划'">整理工作计划 <Ico name="next" :size="15" /></button><button @click="currentSession.draft = '帮我分析附件，提炼关键结论'">分析文件内容 <Ico name="next" :size="15" /></button></div></div><template v-for="item in items" :key="item.key"><MessageBubble v-if="item.type === 'message'" :message="item.message" /><TaskTimelineCard v-else :steps="item.steps" :running="busy(currentSession) && item === items[items.length - 1]" /></template><div v-if="busy(currentSession)" class="run-state caption muted" role="status"><span class="spinner" />{{ currentSession.state === 'stopping' ? '正在停止，等待电脑确认…' : currentSession.state === 'sending' ? '正在发送…' : '北极星正在工作…' }}</div><p v-else-if="currentSession.state === 'stopped'" class="caption muted">已停止 · 已生成的内容已保留</p><div v-if="currentSession.state === 'unknown'" class="notice"><p>连接曾中断，任务可能仍在电脑上执行。请先在电脑上确认，避免重复发送。</p><button :disabled="currentSession.loading || !connected" @click="loadMessages(currentSession)">刷新历史</button><button :disabled="!connected" @click="currentSession.state = 'idle'; currentSession.reqId = null">我已确认任务结束</button></div><div v-if="currentSession.error" class="error-box" role="alert">{{ currentSession.error }}<button v-if="!busy(currentSession)" @click="loadMessages(currentSession)">重新同步</button></div></div><button v-if="newContent" class="new-content" @click="toBottom(true)">有新内容 ↓</button><ChatComposer :key="`${currentSession.host}/${currentSession.id}`" :session="currentSession" @sent="toBottom(true)" /></section></template>
<style scoped>.chat-page { position: relative; }.page-header { background: var(--p-surface); padding-left: 8px; padding-right: 8px; }.page-header h2 { font-size: 16px; }.environment { flex-shrink: 0; padding: 8px 16px; background: var(--p-surface); border-bottom: 1px solid var(--p-line); display: flex; align-items: center; gap: 8px; color: var(--p-muted); font: var(--p-type-caption); }.environment .dot { margin-left: auto; }.messages { display: flex; flex-direction: column; gap: 24px; padding-top: 24px; padding-bottom: 24px; overflow-anchor: none; }.chat-welcome { padding-top: 8vh; gap: 12px; }.chat-welcome h1 { font-size: 23px; }.suggestions { display: flex; flex-direction: column; width: 100%; max-width: 330px; margin-top: 10px; gap: 8px; }.suggestions button { font-size: 14px; text-align: left; border: 1px solid var(--p-line); background: var(--p-surface); display: flex; align-items: center; justify-content: space-between; }.run-state, .loading { display: flex; align-items: center; gap: 8px; }.new-content { align-self: center; color: var(--p-brand); background: var(--p-brand-soft); box-shadow: var(--p-shadow-card); font-size: 12px; padding: 8px 16px; min-height: 44px; flex-shrink: 0; }</style>
