<script setup lang="ts">
import { back } from '../features/navigation';
import Ico from '../components/Ico.vue';
defineProps<{ computer: { name: string } }>();
</script>
<template><section class="page"><header class="page-header"><button class="icon-btn" aria-label="返回" @click="back"><Ico name="back" /></button><h2>远程画面</h2></header><div class="scroll"><div class="empty remote"><span class="symbol"><Ico name="monitor" :size="40" /></span><span class="badge blue">即将推出</span><h1>让电脑画面，触手可及</h1><p>未来，你可以在手机上查看和操作 {{ computer.name }} 的桌面。</p><p>现在可以通过对话，让北极星帮你继续工作。</p><button class="btn secondary" @click="back">返回</button></div></div></section></template>
<style scoped>.remote { padding-top: 15vh; }.remote h1 { font-size: 22px; }.remote .symbol { width: 100px; height: 100px; border-radius: 28px; margin-bottom: 20px; }</style>
