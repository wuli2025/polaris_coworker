<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { account } from '../core/account';
import { computers, computersLoading, computersError, refreshComputers, chooseComputer, connecting } from '../features/computers';
import { push } from '../features/navigation';
import DeviceCard from '../components/DeviceCard.vue';
import Ico from '../components/Ico.vue';
const online = computed(() => computers.value.filter(c => c.online).length);
const scroll = ref<HTMLElement>(), pull = ref(0); let start = 0;
function touchStart(e: TouchEvent) { start = scroll.value?.scrollTop === 0 ? e.touches[0].clientY : 0; }
function touchMove(e: TouchEvent) { if (start) pull.value = Math.min(90, Math.max(0, (e.touches[0].clientY - start) * .5)); }
function touchEnd() { if (pull.value > 55 && !computersLoading.value) void refreshComputers(); pull.value = 0; start = 0; }
onMounted(() => { if (!computersLoading.value) void refreshComputers(); });
</script>
<template><section class="page"><header class="page-header"><h1>我的电脑</h1><button class="icon-btn" :disabled="computersLoading" aria-label="刷新电脑列表" @click="refreshComputers"><span v-if="computersLoading" class="spinner" /><Ico v-else name="refresh" /></button></header><div ref="scroll" class="scroll" @touchstart.passive="touchStart" @touchmove.passive="touchMove" @touchend="touchEnd" @touchcancel="pull = 0"><div v-if="pull" class="pull caption muted" :style="{ height: pull + 'px' }">{{ pull > 55 ? '松开刷新' : '下拉刷新' }}</div><div class="home-greeting"><p>{{ account?.displayName || '你好' }}，工作随时可以继续。</p><span class="caption muted">{{ computers.length ? `${computers.length} 台电脑 · ${online} 台在线` : '连接属于你的工作空间' }}</span></div><p v-if="computersError" class="error-box" role="alert">{{ computersError }} <button @click="refreshComputers">重试</button></p><div v-if="computersLoading && !computers.length" class="stack" aria-label="正在加载电脑"><div class="skeleton" /><div class="skeleton" /></div><div v-else-if="computers.length" class="stack"><DeviceCard v-for="c in computers" :key="c.nodeId" :computer="c" :disabled="connecting" @connect="chooseComputer(c)" @detail="push({ name: 'device', computer: c })" @remote="push({ name: 'remote', computer: c })" /></div><div v-else-if="!computersError" class="empty"><span class="symbol"><Ico name="monitor" :size="34" /></span><h2>把电脑带在身边</h2><p>在电脑上安装北极星并用同一邮箱登录，电脑就会出现在这里。</p><button class="btn secondary" @click="refreshComputers">我已登录，刷新看看</button></div><div class="home-note row"><Ico name="shield" :size="17" /><p>首次连接时，请在电脑上允许这部手机访问。</p></div></div></section></template>
<style scoped>.home-greeting { margin: 2px 0 24px; }.home-greeting p { font-size: 14px; margin-bottom: 6px; }.home-note { align-items: flex-start; color: var(--p-muted); font: var(--p-type-caption); margin: 24px 4px 0; gap: 8px; }.pull { display: grid; place-items: center; }.error-box { margin-bottom: 16px; }</style>
