<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { listDevices, renameDevice, removeDevice, type Computer } from '../core/account';
import { active, disconnect } from '../core/connect';
import { back } from '../features/navigation';
import { errorText, osLabel, relativeTime, toast } from '../features/feedback';
import { refreshComputers } from '../features/computers';
import BottomSheet from '../components/BottomSheet.vue';
import Ico from '../components/Ico.vue';
defineEmits<{ signout: [] }>();
const devices = ref<Computer[]>([]), loading = ref(false), error = ref(''), selected = ref<Computer | null>(null), name = ref(''), action = ref<'rename' | 'remove' | null>(null), busy = ref(false), actionError = ref('');
async function load() { loading.value = true; error.value = ''; try { devices.value = await listDevices(); } catch (e) { error.value = errorText(e); } finally { loading.value = false; } }
function edit(d: Computer, mode: 'rename' | 'remove') { selected.value = d; name.value = d.name; action.value = mode; actionError.value = ''; }
async function submit() {
  if (!selected.value || busy.value) return;
  busy.value = true; actionError.value = '';
  try {
    const d = selected.value;
    if (action.value === 'rename') await renameDevice(d.nodeId, name.value.trim());
    else { await removeDevice(d.nodeId); if (active.value?.nodeId === d.nodeId) await disconnect(true); }
    action.value = null; toast('设备已更新'); await load(); void refreshComputers();
  } catch (e) { actionError.value = errorText(e); } finally { busy.value = false; }
}
onMounted(load);
</script>
<template><section class="page"><header class="page-header"><button class="icon-btn" aria-label="返回" @click="back"><Ico name="back" /></button><h2>设备与授权</h2><button class="icon-btn" aria-label="刷新设备台账" :disabled="loading" @click="load"><Ico name="refresh" /></button></header><div class="scroll stack"><p class="caption muted">这些设备使用你的账号登录。移出设备后，它需要重新登录。</p><p v-if="error" class="error-box" role="alert">{{ error }}</p><div v-if="loading && !devices.length" class="skeleton" /><article v-for="d in devices" :key="d.nodeId" class="card"><div class="row"><span class="symbol"><Ico :name="['android', 'ios', 'mobile'].includes(d.os.toLowerCase()) ? 'phone' : 'monitor'" /></span><div class="grow"><strong>{{ d.name }}</strong><p class="caption muted">{{ osLabel(d.os) }}<span v-if="d.self"> · 本机</span></p></div><span class="badge" :class="{ online: d.online && !d.revoked }">{{ d.revoked ? '已移出' : d.online ? '在线' : '离线' }}</span></div><p class="caption muted last-seen">最近在线：{{ relativeTime(d.lastSeen) }}</p><div v-if="!d.revoked" class="row"><button class="btn secondary grow" @click="edit(d, 'rename')">重命名</button><button class="btn danger grow" @click="edit(d, 'remove')">{{ d.self ? '移出本机' : '移出设备' }}</button></div></article><div v-if="!loading && !error && !devices.length" class="empty"><p>暂无设备记录</p></div></div><BottomSheet :open="!!action" :title="action === 'rename' ? '重命名设备' : '移出设备？'" @close="!busy && (action = null)"><form class="stack" @submit.prevent="selected?.self && action === 'remove' ? (action = null, $emit('signout')) : submit()"><label v-if="action === 'rename'" class="stack">设备名称<input v-model="name" maxlength="80" required :disabled="busy" /></label><p v-else class="muted">{{ selected?.self ? '移出本机会退出当前账号。' : `移出「${selected?.name}」后，该设备需要重新登录。` }}</p><p v-if="actionError" class="error-box" role="alert">{{ actionError }}</p><button class="btn full" :class="{ danger: action === 'remove' }" :disabled="busy || (action === 'rename' && !name.trim())">{{ busy ? '正在处理…' : action === 'rename' ? '保存名称' : '确认移出' }}</button></form></BottomSheet></section></template>
<style scoped>.last-seen { margin: 14px 0; }</style>
