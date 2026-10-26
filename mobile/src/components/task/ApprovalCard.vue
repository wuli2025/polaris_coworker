<script setup lang="ts">
// Protocol-neutral component. No live approval topic/command exists in legacy chat:stream.
withDefaults(defineProps<{ title: string; description: string; state?: 'unavailable' | 'pending' | 'submitting' | 'allowed' | 'denied' | 'expired' | 'elsewhere'; error?: string }>(), { state: 'unavailable' });
defineEmits<{ decide: [decision: 'allow' | 'deny'] }>();
</script>
<template><article class="approval"><h3>{{ title }}</h3><p>{{ description }}</p><p v-if="state === 'unavailable'" class="caption">当前电脑暂不支持手机审批，请在电脑上处理。</p><div v-else-if="state === 'pending' || state === 'submitting'" class="row"><button class="btn secondary grow" :disabled="state === 'submitting'" @click="$emit('decide', 'deny')">拒绝</button><button class="btn grow" :disabled="state === 'submitting'" @click="$emit('decide', 'allow')">{{ state === 'submitting' ? '等待确认…' : '允许一次' }}</button></div><p v-else role="status">{{ ({ allowed: '已允许', denied: '已拒绝', expired: '请求已过期', elsewhere: '已在电脑上处理' })[state] }}</p><p v-if="error" class="danger" role="alert">{{ error }}</p></article></template>
<style scoped>.approval { border: 1px solid var(--p-warning); border-radius: 14px; padding: 16px; background: var(--p-surface); }.approval h3 { color: var(--p-warning); }.approval p { font: var(--p-type-secondary); margin: 10px 0; color: var(--p-muted); }</style>
