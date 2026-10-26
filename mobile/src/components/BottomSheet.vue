<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { registerBack } from '../features/navigation';
import Ico from './Ico.vue';
const props = defineProps<{ open: boolean; title: string }>();
const emit = defineEmits<{ close: [] }>();
const panel = ref<HTMLElement>();
let unregister: (() => void) | undefined;
let previous: HTMLElement | null = null;
function close() { emit('close'); }
watch(() => props.open, async value => {
  unregister?.(); unregister = undefined;
  if (value) {
    previous = document.activeElement as HTMLElement; previous?.blur();
    unregister = registerBack(close); await nextTick(); panel.value?.focus();
  } else previous?.focus({ preventScroll: true });
}, { immediate: true });
onBeforeUnmount(() => unregister?.());
function trap(e: KeyboardEvent) {
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
  if (e.key !== 'Tab') return;
  const elements = Array.from(panel.value?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),textarea,select,[tabindex="0"]') ?? []);
  const first = elements[0], last = elements[elements.length - 1];
  if (!first) { e.preventDefault(); return; }
  if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.value)) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && (document.activeElement === last || document.activeElement === panel.value)) { e.preventDefault(); first.focus(); }
}
</script>
<template><Teleport to="body"><Transition name="sheet"><div v-if="open" class="sheet-overlay" @click.self="close"><section ref="panel" class="sheet-panel" role="dialog" aria-modal="true" :aria-label="title" tabindex="-1" @keydown="trap"><div class="handle" /><header class="row spread"><h2>{{ title }}</h2><button class="icon-btn" aria-label="关闭面板" @click="close"><Ico name="close" /></button></header><div class="sheet-content"><slot /></div></section></div></Transition></Teleport></template>
<style scoped>
.sheet-overlay { position: fixed; inset: 0; background: var(--p-scrim); z-index: 100; display: flex; align-items: flex-end; justify-content: center; padding-top: calc(24px + var(--p-safe-top)); padding-bottom: var(--p-keyboard); }
.sheet-panel { background: var(--p-surface); width: 100%; max-width: 760px; max-height: 90%; border-radius: 24px 24px 0 0; padding: 8px 20px calc(20px + var(--p-safe-bottom)); display: flex; flex-direction: column; outline: 0; box-shadow: var(--p-shadow-overlay); }
.handle { width: 36px; height: 4px; background: var(--p-line); border-radius: 4px; margin: 0 auto 8px; }
header { flex-shrink: 0; margin-bottom: 12px; }.sheet-content { min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
.sheet-enter-active, .sheet-leave-active { transition: opacity var(--p-duration-sheet); }.sheet-enter-active .sheet-panel, .sheet-leave-active .sheet-panel { transition: transform var(--p-duration-sheet) var(--p-ease-out); }
.sheet-enter-from, .sheet-leave-to { opacity: 0; }.sheet-enter-from .sheet-panel, .sheet-leave-to .sheet-panel { transform: translateY(100%); }
</style>
