import { ref } from 'vue';
import { invoke } from '../core/net';
import { active, connected } from '../core/connect';
import { errorText } from './feedback';
export interface Provider { id: string; name: string; category?: string; hasKey?: boolean }
export interface Skill { id: string; name: string; description: string; installed?: boolean }
export const providers = ref<Provider[]>([]), skills = ref<Skill[]>([]);
export const providerError = ref(''), skillError = ref('');
export const providerLoading = ref(false), skillLoading = ref(false);
export const chosenProviderId = ref('auto'), chosenSkillIds = ref<string[]>([]), deepWork = ref(false), hostCurrentProvider = ref('');
let epoch = 0;
export function resetPickers() {
  epoch++; providers.value = []; skills.value = []; providerError.value = ''; skillError.value = '';
  chosenProviderId.value = 'auto'; chosenSkillIds.value = []; deepWork.value = false; hostCurrentProvider.value = '';
  providerLoading.value = skillLoading.value = false;
}
export async function loadProviders() {
  if (!connected.value || providerLoading.value) return;
  const gen = epoch, host = active.value?.nodeId;
  providerLoading.value = true; providerError.value = '';
  try {
    const r = await invoke<{ providers?: Provider[]; currentId?: string }>('provider_list');
    if (gen !== epoch || host !== active.value?.nodeId) return;
    // Explicit allowlist: older servers may return extra confidential provider fields.
    providers.value = (r.providers ?? []).map(p => ({ id: p.id, name: p.name, category: p.category, hasKey: p.hasKey }));
    hostCurrentProvider.value = r.currentId ?? '';
  } catch (e) { if (gen === epoch) providerError.value = errorText(e); }
  finally { if (gen === epoch) providerLoading.value = false; }
}
export async function loadSkills() {
  if (!connected.value || skillLoading.value) return;
  const gen = epoch, host = active.value?.nodeId;
  skillLoading.value = true; skillError.value = '';
  try {
    const r = await invoke<Skill[]>('list_skills');
    if (gen !== epoch || host !== active.value?.nodeId) return;
    skills.value = (r ?? []).filter(s => s.installed !== false);
  } catch (e) { if (gen === epoch) skillError.value = errorText(e); }
  finally { if (gen === epoch) skillLoading.value = false; }
}
export function toggleSkill(id: string) {
  chosenSkillIds.value = chosenSkillIds.value.includes(id) ? chosenSkillIds.value.filter(s => s !== id) : [...chosenSkillIds.value, id];
}
