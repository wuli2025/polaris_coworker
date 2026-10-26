<script setup lang="ts">
import { computed } from 'vue';
import type { Bubble } from '../../features/chat';
import { splitReasoning } from '../../features/markdown';
import { toast } from '../../features/feedback';
import MarkdownBody from './MarkdownBody.vue';
import ReasoningSummary from './ReasoningSummary.vue';
import ArtifactCard from '../artifact/ArtifactCard.vue';
import Ico from '../Ico.vue';
const props = defineProps<{ message: Bubble }>();
const content = computed(() => splitReasoning(props.message.text));
const artifacts = computed(() => [...new Set(props.message.artifacts ?? [])].filter(p => !p.endsWith('/')));
async function copy() { try { await navigator.clipboard.writeText(props.message.text); toast('已复制'); } catch { toast('无法自动复制，请长按文字选择复制'); } }
</script>
<template><article v-if="message.role === 'user'" class="user-message"><p>{{ message.text }}</p><div v-if="artifacts.length" class="stack attachments"><ArtifactCard v-for="path in artifacts" :key="path" :path="path" /></div></article><article v-else-if="message.role === 'error'" class="error-box" role="alert">{{ message.text }}</article><article v-else class="assistant-message"><div class="assistant-label"><Ico name="star" :size="17" /><span>北极星</span></div><ReasoningSummary :text="message.reasoning || content.reasoning" /><MarkdownBody v-if="content.body" :text="content.body" /><div v-if="artifacts.length" class="stack artifacts"><ArtifactCard :path="artifacts[0]" /><details v-if="artifacts.length > 1"><summary>更多产物 · {{ artifacts.length - 1 }}</summary><div class="stack"><ArtifactCard v-for="path in artifacts.slice(1)" :key="path" :path="path" /></div></details></div><button v-if="content.body" class="icon-btn copy muted" aria-label="复制回复" @click="copy"><Ico name="copy" :size="16" /></button></article></template>
<style scoped>.user-message { max-width: 89%; align-self: flex-end; background: var(--p-user-bg); color: var(--p-user-text); padding: 12px 16px; border-radius: 20px 20px 4px 20px; margin-left: auto; overflow-wrap: anywhere; }.user-message > p { white-space: pre-wrap; user-select: text; }.assistant-message { width: 100%; min-width: 0; }.assistant-label { display: flex; gap: 7px; align-items: center; font-size: 12px; font-weight: 600; color: var(--p-brand); margin-bottom: 14px; }.artifacts, .attachments { margin-top: 14px; gap: 8px; }.copy { margin: 4px 0 -10px -10px; }.artifacts summary { min-height: 44px; cursor: pointer; font: var(--p-type-caption); padding: 12px 0; color: var(--p-muted); }</style>
