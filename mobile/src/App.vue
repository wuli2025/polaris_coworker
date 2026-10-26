<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { App as NativeApp } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import { signedIn, heartbeat, signOut, account } from './core/account';
import { active, connected, phase, disconnect, forgetAllSessions } from './core/connect';
import { tab, route, back, goTab } from './features/navigation';
import { chooseComputer, refreshComputers, resetComputers, computersLoading } from './features/computers';
import { attachChat, detachChat, resetChat, flushChat, prepareHost } from './features/chat';
import { resetPickers } from './features/pickers';
import { closePreview } from './features/artifacts';
import { toast } from './features/feedback';
import AppShell from './components/AppShell.vue';
import BottomTabs from './components/BottomTabs.vue';
import PreviewOverlay from './components/PreviewOverlay.vue';
import Toast from './components/Toast.vue';
import LoginScreen from './screens/LoginScreen.vue';
import ComputersScreen from './screens/ComputersScreen.vue';
import ConnectionScreen from './screens/ConnectionScreen.vue';
import DeviceDetailScreen from './screens/DeviceDetailScreen.vue';
import TasksScreen from './screens/TasksScreen.vue';
import ChatScreen from './screens/ChatScreen.vue';
import RemoteScreen from './screens/RemoteScreen.vue';
import MeScreen from './screens/MeScreen.vue';
import DevicesScreen from './screens/DevicesScreen.vue';
const signingOut = ref(false);
let directoryTimer: ReturnType<typeof setInterval> | undefined, heartbeatTimer: ReturnType<typeof setInterval> | undefined;
let offBack: PluginListenerHandle | undefined, offState: PluginListenerHandle | undefined;
let lastBack = 0, authGeneration = 0;
const media = window.matchMedia('(prefers-color-scheme: dark)');
function syncTheme() {
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', media.matches ? '#11171e' : '#f6f7f8');
  if (Capacitor.isNativePlatform()) void StatusBar.setStyle({ style: media.matches ? Style.Dark : Style.Light }).catch(() => {});
}
function stopTimers() { clearInterval(directoryTimer); clearInterval(heartbeatTimer); }
function foreground() {
  if (!signedIn.value || document.hidden) return;
  void heartbeat(); if (!computersLoading.value) void refreshComputers();
}
function visibility() { if (document.hidden) flushChat(); else foreground(); }
watch(() => [phase.value, active.value?.nodeId], () => {
  if (connected.value && active.value && signedIn.value) attachChat(active.value.nodeId);
  else detachChat();
}, { flush: 'sync' });
watch(() => active.value?.nodeId, id => { prepareHost(id ?? ''); resetPickers(); closePreview(); }, { flush: 'sync', immediate: true });
watch(signedIn, async value => {
  const generation = ++authGeneration; stopTimers(); goTab('computers');
  if (!value) {
    closePreview(); resetChat(); resetPickers(); resetComputers(); forgetAllSessions();
    await disconnect(true); return;
  }
  void heartbeat(); void refreshComputers();
  directoryTimer = setInterval(() => { if (!document.hidden && !computersLoading.value) void refreshComputers(); }, 30000);
  heartbeatTimer = setInterval(() => { if (!document.hidden) void heartbeat(); }, 60000);
  const previous = active.value;
  if (previous && generation === authGeneration && account.value) await chooseComputer(previous, false);
}, { immediate: true });
async function logout() {
  if (signingOut.value) return;
  signingOut.value = true; stopTimers(); closePreview(); resetChat();
  try { await disconnect(true); forgetAllSessions(); await signOut(); }
  finally { signingOut.value = false; }
}
function handleBack() {
  if (back()) return;
  if (!Capacitor.isNativePlatform()) return;
  if (Date.now() - lastBack < 2000) void NativeApp.exitApp();
  else { lastBack = Date.now(); toast('再按一次返回键退出北极星'); }
}
function keydown(e: KeyboardEvent) { if (e.key === 'Escape' && back()) e.preventDefault(); }
onMounted(async () => {
  syncTheme(); media.addEventListener('change', syncTheme);
  window.addEventListener('keydown', keydown); document.addEventListener('visibilitychange', visibility);
  if (Capacitor.isNativePlatform()) {
    offBack = await NativeApp.addListener('backButton', handleBack);
    offState = await NativeApp.addListener('appStateChange', ({ isActive }) => { if (isActive) foreground(); else flushChat(); });
  }
});
onBeforeUnmount(() => {
  stopTimers(); detachChat(); void offBack?.remove(); void offState?.remove();
  media.removeEventListener('change', syncTheme); window.removeEventListener('keydown', keydown); document.removeEventListener('visibilitychange', visibility);
});
</script>
<template><AppShell><LoginScreen v-if="!signedIn" /><template v-else><ConnectionScreen v-if="route?.name === 'connection'" /><ChatScreen v-else-if="route?.name === 'chat'" /><DeviceDetailScreen v-else-if="route?.name === 'device'" :computer="route.computer" /><RemoteScreen v-else-if="route?.name === 'remote'" :computer="route.computer" /><DevicesScreen v-else-if="route?.name === 'devices'" @signout="logout" /><ComputersScreen v-else-if="tab === 'computers'" /><TasksScreen v-else-if="tab === 'tasks'" /><MeScreen v-else :signing-out="signingOut" @signout="logout" /><BottomTabs v-if="!route" /></template></AppShell><PreviewOverlay /><Toast /></template>
