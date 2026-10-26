<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { loginWithCode, sendCode } from '../core/account';
import { errorText } from '../features/feedback';
import Ico from '../components/Ico.vue';
const email = ref(''), code = ref(''), error = ref(''), busy = ref(false), sending = ref(false), sentTo = ref('');
const now = ref(Date.now()), until = ref(0);
const countdown = computed(() => Math.max(0, Math.ceil((until.value - now.value) / 1000)));
const validEmail = computed(() => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim()));
let timer: ReturnType<typeof setInterval> | undefined;
onMounted(() => { timer = setInterval(() => now.value = Date.now(), 500); });
onBeforeUnmount(() => clearInterval(timer));
async function requestCode() {
  if (!validEmail.value || countdown.value || sending.value) return;
  sending.value = true; error.value = '';
  try { await sendCode(email.value); sentTo.value = email.value.trim(); until.value = Date.now() + 60000; now.value = Date.now(); }
  catch (e) { error.value = errorText(e); } finally { sending.value = false; }
}
async function login() {
  if (!validEmail.value || !/^\d{6}$/.test(code.value) || busy.value) return;
  busy.value = true; error.value = '';
  try { await loginWithCode(email.value, code.value); } catch (e) { error.value = errorText(e); } finally { busy.value = false; }
}
</script>
<template><main class="login scroll"><div class="wordmark"><Ico name="star" :size="25" /><span>POLARIS <b>北极星</b></span></div><div class="login-intro"><div class="logo"><Ico name="star" :size="46" /></div><h1>你的电脑，<br />随时在身边。</h1><p>登录北极星，让想法在电脑上继续。</p></div><form class="stack login-form" @submit.prevent="login"><label class="stack field">邮箱地址<input v-model="email" type="email" inputmode="email" autocomplete="email" autocapitalize="none" placeholder="请输入常用邮箱" :disabled="busy || sending" required /></label><label class="stack field">验证码<span class="code-row"><input :value="code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" placeholder="6 位数字验证码" :disabled="busy" required @input="code = ($event.target as HTMLInputElement).value.replace(/\D/g, '').slice(0, 6)" /><button type="button" :disabled="!validEmail || countdown > 0 || sending || busy" @click="requestCode">{{ sending ? '发送中…' : countdown ? `${countdown}s 后重发` : '发送验证码' }}</button></span></label><p v-if="sentTo" class="caption success" role="status">验证码已发送至 {{ sentTo }}</p><p v-if="error" class="error-box" role="alert">{{ error }}</p><button class="btn full login-submit" :disabled="!validEmail || code.length !== 6 || busy"><span v-if="busy" class="spinner" />{{ busy ? '正在登录…' : '登录 / 注册' }}<Ico v-if="!busy" name="next" :size="18" /></button><p class="caption muted">首次使用将自动创建账号。请与电脑端使用同一邮箱。</p></form><div class="login-foot"><Ico name="shield" :size="16" /><span>你的设备 · 你的工作空间</span></div></main></template>
<style scoped>
.login { padding: 28px 28px calc(24px + var(--p-safe-bottom)); }.wordmark { display: flex; align-items: center; gap: 10px; color: var(--p-brand); font-size: 14px; letter-spacing: 2px; font-weight: 600; }.wordmark b { font-size: 12px; letter-spacing: 1px; margin-left: 8px; color: var(--p-muted); font-weight: 400; }
.login-intro { margin: clamp(32px, 8vh, 76px) 0 32px; }.logo { width: 80px; height: 80px; border: 1px solid var(--p-line); border-radius: 24px; background: var(--p-surface); color: var(--p-brand); display: grid; place-items: center; margin-bottom: 28px; box-shadow: var(--p-shadow-card); }
.login h1 { font-size: 32px; line-height: 1.4; letter-spacing: -.5px; }.login-intro p { color: var(--p-muted); font-size: 14px; margin-top: 12px; }.login-form { max-width: 420px; }.field { gap: 8px; font-size: 13px; font-weight: 500; }.field input { font-size: 16px; font-weight: 400; width: 100%; height: 52px; }.code-row { display: flex; background: var(--p-surface); border: 1px solid var(--p-line); border-radius: 10px; }.code-row:focus-within { border-color: var(--p-brand); }.code-row input { border: 0; flex: 1; background: transparent; }.code-row button { color: var(--p-brand); font-size: 13px; white-space: nowrap; min-width: 112px; }.login-submit { height: 52px; margin-top: 8px; }.login-foot { margin-top: 48px; display: flex; gap: 8px; align-items: center; justify-content: center; color: var(--p-muted); font-size: 12px; }
@media (min-width: 540px) { .login { padding-left: 80px; padding-right: 80px; } }
</style>
