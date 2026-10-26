<script setup lang="ts">
import { computed, onBeforeUnmount } from 'vue';
import { active, phase, phaseMessage, connected } from '../core/connect';
import { deviceName } from '../core/account';
import { cancelConnection, chooseComputer, connecting } from '../features/computers';
import { goTab, registerBack } from '../features/navigation';
import Ico from '../components/Ico.vue';
const title = computed(() => ({ idle: '连接已取消', tunnel: '正在连接电脑', auth: '正在验证身份', approval: '请在电脑上点「允许」', ready: '连接已建立', error: '暂时没有连上' }[phase.value]));
const off = registerBack(() => { void cancelConnection(); }); onBeforeUnmount(off);
</script>
<template><section class="page"><header class="page-header"><button class="icon-btn" aria-label="返回我的电脑" @click="cancelConnection"><Ico name="back" /></button><h2>连接电脑</h2></header><div class="scroll"><div class="empty connection"><span class="orbit"><Ico :name="phase === 'approval' ? 'shield' : 'monitor'" :size="42" /></span><span v-if="connecting && phase !== 'approval'" class="spinner" /><h1>{{ title }}</h1><p v-if="phase === 'approval'">电脑已收到连接请求。确认是你自己的手机后，允许本次访问。</p><p v-else-if="phase === 'tunnel' || phase === 'auth'">正在为你连接 {{ active?.name }}，请稍候。</p></div><div class="card stack"><div class="row spread"><span class="muted">请求设备</span><strong>{{ deviceName() }}</strong></div><div class="row spread"><span class="muted">目标电脑</span><strong>{{ active?.name }}</strong></div></div><p v-if="phaseMessage" class="connection-message" :class="phase === 'error' ? 'error-box' : 'notice'" role="status">{{ phaseMessage }}</p><button v-if="phase === 'error' && active" class="btn full" :disabled="connecting" @click="chooseComputer(active)">重新连接</button><button v-if="connected" class="btn full" @click="goTab('tasks')">进入会话</button><button class="btn secondary full cancel" @click="cancelConnection">{{ connecting ? '取消连接' : '返回我的电脑' }}</button></div></section></template>
<style scoped>.connection { padding-top: 36px; padding-bottom: 32px; }.connection h1 { font-size: 22px; }.orbit { width: 108px; height: 108px; border-radius: 50%; background: var(--p-brand-soft); color: var(--p-brand); display: grid; place-items: center; border: 1px solid var(--p-line); box-shadow: 0 0 0 10px var(--p-surface); margin-bottom: 22px; }.connection-message { margin: 20px 0; }.cancel { margin-top: 12px; }</style>
