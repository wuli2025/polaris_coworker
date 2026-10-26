<script setup lang="ts">defineProps<{ text: string }>();</script>
<template><details v-if="text" class="reasoning"><summary>思考过程</summary><p>{{ text }}</p></details></template>
<style scoped>.reasoning { border-left: 2px solid var(--p-line); padding-left: 12px; color: var(--p-muted); font: var(--p-type-secondary); margin: 12px 0 16px; }summary { cursor: pointer; min-height: 44px; padding: 10px 0; }p { white-space: pre-wrap; max-height: 320px; overflow: auto; padding: 8px 0; user-select: text; }</style>
