<script setup lang="ts">
import { watch } from 'vue';
import { active, connected } from '../core/connect';
import { computers, computersLoading, computersError, refreshComputers, chooseComputer } from '../features/computers';
import type { Computer } from '../core/account';
import BottomSheet from './BottomSheet.vue';
import Ico from './Ico.vue';
import { osLabel } from '../features/feedback';
const props = defineProps<{ open: boolean }>();
const emit = defineEmits<{ close: [] }>();
watch(() => props.open, v => { if (v) void refreshComputers(); });
function pick(c: Computer) { emit('close'); void chooseComputer(c); }
</script>
<template><BottomSheet :open="open" title="切换电脑" @close="$emit('close')"><p class="caption muted">切换后，已发起的任务仍在原电脑上执行。</p><p v-if="computersError" class="error-box">{{ computersError }}</p><p v-if="computersLoading" class="muted">正在刷新…</p><button v-for="c in computers" :key="c.nodeId" class="list-row" @click="pick(c)"><span class="symbol"><Ico name="monitor" /></span><span class="grow"><strong>{{ c.name }}</strong><small>{{ osLabel(c.os) }} · {{ c.online ? '在线' : '离线' }}</small></span><Ico v-if="connected && active?.nodeId === c.nodeId" name="check" class="brand" /><Ico v-else name="next" /></button><div v-if="!computersLoading && !computers.length" class="empty"><p>在电脑上安装北极星并用同一邮箱登录。</p></div><button class="btn quiet full" :disabled="computersLoading" @click="refreshComputers">刷新列表</button></BottomSheet></template>
