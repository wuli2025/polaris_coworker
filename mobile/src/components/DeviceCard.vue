<script setup lang="ts">
import type { Computer } from '../core/account';
import { active, connected } from '../core/connect';
import { osLabel, relativeTime } from '../features/feedback';
import Ico from './Ico.vue';
defineProps<{ computer: Computer; disabled?: boolean }>();
defineEmits<{ connect: []; detail: []; remote: [] }>();
</script>
<template><article class="card device" :class="{ selected: connected && active?.nodeId === computer.nodeId }"><button class="device-main full" :disabled="disabled" :aria-label="`连接${computer.name}`" @click="$emit('connect')"><span class="symbol"><Ico name="monitor" :size="26" /></span><span class="grow"><strong>{{ computer.name }}</strong><small>{{ osLabel(computer.os, '电脑') }}<span v-if="connected && active?.nodeId === computer.nodeId"> · 当前连接</span></small></span><span class="badge" :class="{ online: computer.online }"><i class="dot" />{{ computer.online ? '在线' : '离线' }}</span></button><p class="caption muted device-meta">{{ computer.online ? '电脑已上线，随时继续工作' : `最近在线：${relativeTime(computer.lastSeen)}` }}</p><div class="row actions"><button class="btn grow" :class="{ secondary: !computer.online }" :disabled="disabled" @click="$emit('connect')">{{ connected && active?.nodeId === computer.nodeId ? '进入会话' : computer.online ? '连接电脑' : '尝试连接' }}</button><button class="btn secondary grow" @click="$emit('remote')">远程画面</button><button class="icon-btn muted" aria-label="电脑详情" @click="$emit('detail')"><Ico name="info" /></button></div></article></template>
<style scoped>.device { padding: 16px; }.device.selected { border-color: var(--p-brand); }.device-main { display: flex; align-items: center; gap: 12px; padding: 0; text-align: left; }.device-main strong { display: block; overflow-wrap: anywhere; }.device-main small { display: block; color: var(--p-muted); margin-top: 2px; }.device-meta { margin: 16px 0; }.actions { gap: 8px; }</style>
