<script setup lang="ts">
import { watch } from 'vue';
import { skills, skillError, skillLoading, chosenSkillIds, toggleSkill, loadSkills } from '../features/pickers';
import BottomSheet from './BottomSheet.vue';
import Ico from './Ico.vue';
const props = defineProps<{ open: boolean }>(); defineEmits<{ close: [] }>();
watch(() => props.open, v => { if (v) void loadSkills(); });
</script>
<template><BottomSheet :open="open" title="选择技能" @close="$emit('close')"><p class="caption muted">选择电脑已安装的技能，随下一条消息使用。</p><p v-if="skillLoading" class="notice">正在加载技能…</p><p v-if="skillError" class="error-box">{{ skillError }}<button @click="loadSkills">重试</button></p><button v-for="s in skills" :key="s.id" class="list-row" :aria-pressed="chosenSkillIds.includes(s.id)" @click="toggleSkill(s.id)"><span class="symbol"><Ico name="spark" /></span><span class="grow"><strong>{{ s.name }}</strong><small>{{ s.description }}</small></span><Ico v-if="chosenSkillIds.includes(s.id)" name="check" class="brand" /></button><div v-if="!skills.length && !skillLoading && !skillError" class="empty"><p>电脑上还没有安装技能。</p></div><div class="row skill-actions"><button v-if="chosenSkillIds.length" class="btn secondary" @click="chosenSkillIds = []">清空</button><button class="btn grow" @click="$emit('close')">完成{{ chosenSkillIds.length ? ` · ${chosenSkillIds.length} 项` : '' }}</button></div></BottomSheet></template>
<style scoped>.skill-actions { margin-top: 16px; }</style>
