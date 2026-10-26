<script setup lang="ts">
import { tab, goTab, type Tab } from '../features/navigation';
import Ico from './Ico.vue';
const tabs: { id: Tab; label: string; icon: string }[] = [{ id: 'computers', label: '我的电脑', icon: 'monitor' }, { id: 'tasks', label: '任务', icon: 'chat' }, { id: 'me', label: '我的', icon: 'user' }];
</script>
<template><nav class="tabs" aria-label="主导航"><button v-for="t in tabs" :key="t.id" :class="{ selected: tab === t.id }" :aria-current="tab === t.id ? 'page' : undefined" @click="goTab(t.id)"><Ico :name="t.icon" :size="22" /><span>{{ t.label }}</span></button></nav></template>
<style scoped>
.tabs { display: flex; background: var(--p-surface); border-top: 1px solid var(--p-line); padding: 4px 12px calc(4px + var(--p-safe-bottom)); flex-shrink: 0; }
.tabs button { flex: 1; min-height: 56px; display: flex; align-items: center; justify-content: center; flex-direction: column; gap: 4px; color: var(--p-muted); font: var(--p-type-caption); padding: 4px; }
.tabs .selected { color: var(--p-brand); font-weight: 600; }
</style>
