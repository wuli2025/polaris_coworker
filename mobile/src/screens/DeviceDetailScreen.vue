<script setup lang="ts">
import { computed } from 'vue';
import type { Computer } from '../core/account';
import { active, connected, disconnect, phaseMessage } from '../core/connect';
import { computers, chooseComputer, connecting } from '../features/computers';
import { back, push } from '../features/navigation';
import { osLabel, relativeTime } from '../features/feedback';
import Ico from '../components/Ico.vue';
const props = defineProps<{ computer: Pick<Computer, 'nodeId' | 'name'> }>();
const detail = computed(() => computers.value.find(c => c.nodeId === props.computer.nodeId));
</script>
<template><section class="page"><header class="page-header"><button class="icon-btn" aria-label="返回" @click="back"><Ico name="back" /></button><h2>电脑详情</h2></header><div class="scroll stack"><div class="empty"><span class="symbol"><Ico name="monitor" :size="36" /></span><h1>{{ detail?.name || computer.name }}</h1><span class="badge" :class="{ online: detail?.online }"><i class="dot" />{{ detail ? detail.online ? '在线' : '离线' : '状态未知' }}</span></div><div class="card"><div class="list-row spread"><span class="muted">操作系统</span><span>{{ osLabel(detail?.os, '未知') }}</span></div><div class="list-row spread"><span class="muted">北极星版本</span><span>{{ detail?.ver || '未知' }}</span></div><div class="list-row spread"><span class="muted">最近在线</span><span>{{ relativeTime(detail?.lastSeen ?? 0) }}</span></div><div class="list-row spread"><span class="muted">手机连接</span><span :class="{ success: connected && active?.nodeId === computer.nodeId }">{{ connected && active?.nodeId === computer.nodeId ? '已连接' : '未连接' }}</span></div></div><p v-if="active?.nodeId === computer.nodeId && phaseMessage" class="notice">{{ phaseMessage }}</p><button class="btn full" :disabled="connecting" @click="chooseComputer(computer)">{{ connected && active?.nodeId === computer.nodeId ? '进入会话' : '连接电脑' }}</button><button class="btn secondary full" @click="push({ name: 'remote', computer })"><Ico name="monitor" />远程画面<span class="badge">即将推出</span></button><button v-if="connected && active?.nodeId === computer.nodeId" class="btn quiet full" @click="disconnect()">断开连接</button></div></section></template>
