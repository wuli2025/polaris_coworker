<script setup lang="ts">
import { artifactIcon, baseName, fileKind, openPreview } from '../../features/artifacts';
import Ico from '../Ico.vue';
defineProps<{ path: string }>();
</script>
<template><button class="artifact full" @click="openPreview(path)"><span class="symbol"><Ico :name="artifactIcon(path)" :size="24" /></span><span class="grow"><strong class="ellipsis">{{ baseName(path) }}</strong><small>{{ ({ image: '图片', video: '视频', audio: '音频', html: '网页', md: 'Markdown 文档', text: '文本文件', other: '文件' })[fileKind(path)] }} · 点击预览</small></span><Ico name="next" :size="18" class="muted" /></button></template>
<style scoped>.artifact { display: flex; gap: 12px; align-items: center; padding: 14px; background: var(--p-surface); border: 1px solid var(--p-line); border-radius: 14px; text-align: left; color: var(--p-text); }.artifact strong { font-size: 14px; display: block; }.artifact small { display: block; color: var(--p-muted); margin-top: 4px; }</style>
