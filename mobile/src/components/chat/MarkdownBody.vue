<script setup lang="ts">
import { computed } from 'vue';
import { safeMarkdown } from '../../features/markdown';
import { openPreview } from '../../features/artifacts';
const props = defineProps<{ text: string }>();
const html = computed(() => safeMarkdown(props.text));
function activate(e: Event) {
  const target = (e.target as HTMLElement)?.closest('[data-path]');
  if (!target) return;
  const path = target.getAttribute('data-path'); if (path) { e.preventDefault(); openPreview(path); }
}
</script>
<template><div class="md" @click="activate" @keydown.enter="activate" v-html="html" /></template>
