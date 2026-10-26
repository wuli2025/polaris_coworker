<script setup lang="ts">
import { ref } from 'vue';
import { account } from '../core/account';
import { active, connected, phaseMessage } from '../core/connect';
import { APP_VERSION, fetchLatest, hasUpdate, downloadUrls, type MobileLatest } from '../core/update';
import { push } from '../features/navigation';
import { errorText, toast } from '../features/feedback';
import BottomSheet from '../components/BottomSheet.vue';
import Ico from '../components/Ico.vue';
defineProps<{ signingOut: boolean }>();
defineEmits<{ signout: [] }>();
const checking = ref(false), updateOpen = ref(false), latest = ref<MobileLatest | null>(null), checkError = ref(''), signoutOpen = ref(false);
async function check() {
  checking.value = true; checkError.value = '';
  try {
    latest.value = await fetchLatest();
    if (!latest.value) throw new Error('暂时无法检查更新，请稍后重试');
    if (hasUpdate(latest.value)) updateOpen.value = true; else toast('已经是最新版本');
  } catch (e) { checkError.value = errorText(e); } finally { checking.value = false; }
}
function openDownload(url: string) { if (/^https?:\/\//i.test(url)) window.open(url, '_blank', 'noopener,noreferrer'); else toast('更新下载地址无效'); }
</script>
<template><section class="page"><header class="page-header"><h1>我的</h1><Ico name="star" class="brand" :size="24" /></header><div class="scroll"><div class="profile row"><span class="avatar">{{ (account?.displayName || account?.email || '我').slice(0, 1).toUpperCase() }}</span><div class="grow"><h2>{{ account?.displayName || account?.username }}</h2><p class="muted caption email">{{ account?.email }}</p><span class="badge online">账号已登录</span></div></div><div class="card"><button class="list-row" @click="push({ name: 'devices' })"><Ico name="shield" /><span class="grow"><strong>设备与授权</strong><small>管理登录设备与访问许可</small></span><Ico name="next" /></button><button class="list-row" :disabled="!active" @click="active && push({ name: 'device', computer: active })"><Ico name="monitor" /><span class="grow"><strong>当前电脑</strong><small>{{ active?.name || '尚未选择电脑' }}</small></span><span class="caption" :class="connected ? 'success' : 'muted'">{{ connected ? '已连接' : '未连接' }}</span><Ico name="next" /></button></div><p v-if="phaseMessage" class="caption muted connection-detail">{{ phaseMessage }}</p><p class="section-label">应用</p><div class="card"><div class="list-row"><Ico name="eye" /><span class="grow">外观</span><span class="caption muted">跟随系统</span></div><button class="list-row" :disabled="checking" @click="check"><Ico name="refresh" /><span class="grow">检查更新</span><span v-if="checking" class="spinner" /><span v-else class="caption muted">v{{ APP_VERSION }}</span><Ico name="next" /></button></div><p v-if="checkError" class="error-box" role="alert">{{ checkError }}</p><button class="btn danger full signout" :disabled="signingOut" @click="signoutOpen = true"><Ico name="logout" />{{ signingOut ? '正在退出…' : '退出登录' }}</button><div class="footer"><Ico name="star" :size="20" /><span>POLARIS · 北极星</span></div></div><BottomSheet :open="updateOpen" title="发现新版本" @close="updateOpen = false"><div v-if="latest" class="stack"><h2>北极星 {{ latest.version }}</h2><p class="release-notes muted">{{ latest.notes || '新版本已准备好，下载后在系统中完成安装。' }}</p><button v-for="(url, i) in downloadUrls(latest)" :key="url" class="btn full" :class="{ secondary: i > 0 }" @click="openDownload(url)">{{ i ? `备用下载 ${i}` : '下载 Android 安装包' }}</button></div></BottomSheet><BottomSheet :open="signoutOpen" title="退出北极星？" @close="signoutOpen = false"><div class="stack"><p class="muted">这部手机会退出账号，并清除电脑连接凭据。</p><button class="btn danger full" :disabled="signingOut" @click="signoutOpen = false; $emit('signout')">退出登录</button><button class="btn secondary full" @click="signoutOpen = false">取消</button></div></BottomSheet></section></template>
<style scoped>.profile { padding: 20px 0 28px; gap: 16px; }.avatar { width: 64px; height: 64px; border-radius: 20px; display: grid; place-items: center; background: var(--p-brand-soft); color: var(--p-brand); font-size: 28px; flex-shrink: 0; }.email { overflow-wrap: anywhere; margin: 4px 0 8px; }.card { padding-top: 0; padding-bottom: 0; }.connection-detail { padding: 12px 4px; }.signout { margin-top: 28px; }.footer { display: flex; gap: 8px; justify-content: center; align-items: center; color: var(--p-muted); font-size: 11px; letter-spacing: 1px; margin: 36px 0 8px; }.release-notes { white-space: pre-wrap; }.error-box { margin-top: 16px; }</style>
