<script setup lang="ts">
import { computed, watch } from 'vue';
import { providers, providerError, providerLoading, hostCurrentProvider, chosenProviderId, loadProviders } from '../features/pickers';
import BottomSheet from './BottomSheet.vue';
import Ico from './Ico.vue';
const props = defineProps<{ open: boolean }>(); const emit = defineEmits<{ close: [] }>();
watch(() => props.open, v => { if (v) void loadProviders(); });
const sorted = computed(() => [...providers.value].sort((a, b) => Number(b.hasKey ?? false) - Number(a.hasKey ?? false)));
const autoName = computed(() => providers.value.find(p => p.id === hostCurrentProvider.value)?.name);
function choose(id: string) { chosenProviderId.value = id; emit('close'); }
</script>
<template><BottomSheet :open="open" title="选择模型" @close="$emit('close')"><p class="caption muted">用于下一条消息，不影响电脑上的全局设置。</p><button class="list-row" @click="choose('auto')"><span class="symbol"><Ico name="star" /></span><span class="grow"><strong>自动 · 跟随电脑</strong><small>{{ autoName || '使用电脑当前配置的模型' }}</small></span><Ico v-if="chosenProviderId === 'auto'" name="check" class="brand" /></button><p v-if="providerLoading" class="notice">正在加载模型…</p><div v-if="providerError" class="error-box">{{ providerError }}<button @click="loadProviders">重试</button></div><button v-for="p in sorted" :key="p.id" class="list-row" :disabled="p.hasKey === false" @click="choose(p.id)"><span class="symbol">{{ p.name.slice(0, 1) }}</span><span class="grow"><strong>{{ p.name }}</strong><small>{{ p.hasKey === false ? '请先在电脑上配置' : p.category || '已配置模型' }}</small></span><Ico v-if="chosenProviderId === p.id" name="check" class="brand" /></button></BottomSheet></template>
