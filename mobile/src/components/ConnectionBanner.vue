<script setup lang="ts">
import { active, connected, phase, phaseMessage } from '../core/connect';
import { chooseComputer, connecting } from '../features/computers';
import { wsOnline } from '../features/chat';
import Ico from './Ico.vue';
</script>
<template><div v-if="!connected || !wsOnline" class="connection-banner" role="status"><Ico name="info" :size="18" /><span class="grow">{{ phase === 'approval' ? '请在电脑上点「允许」' : phaseMessage || (connected ? '连接中断，正在恢复实时消息…' : '还没有连接电脑') }}</span><button v-if="active" :disabled="connecting" @click="chooseComputer(active, false)">重连</button></div></template>
<style scoped>.connection-banner { display: flex; align-items: center; gap: 8px; padding: 2px 16px; background: var(--p-brand-soft); color: var(--p-brand); font: var(--p-type-caption); flex-shrink: 0; }.connection-banner button { padding: 6px; min-width: 44px; font-size: 13px; }</style>
