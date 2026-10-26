import { computed, ref } from 'vue';
import type { Computer } from '../core/account';
export type Tab = 'computers' | 'tasks' | 'me';
export type Route = { name: 'chat' | 'connection' | 'devices' } | { name: 'device' | 'remote'; computer: Pick<Computer, 'nodeId' | 'name'> };
export const tab = ref<Tab>('computers');
export const stack = ref<Route[]>([]);
export const route = computed(() => stack.value[stack.value.length - 1]);
const overlays: Array<() => void> = [];
export function registerBack(close: () => void): () => void {
  overlays.push(close);
  return () => { const i = overlays.indexOf(close); if (i >= 0) overlays.splice(i, 1); };
}
export function push(r: Route) { stack.value.push(r); }
export function goTab(t: Tab) { stack.value = []; tab.value = t; }
export function back(): boolean {
  if (overlays.length) { overlays[overlays.length - 1](); return true; }
  const focused = document.activeElement as HTMLElement | null;
  if (focused?.matches('input, textarea')) { focused.blur(); return true; }
  if (stack.value.length) { stack.value.pop(); return true; }
  if (tab.value !== 'computers') { tab.value = 'computers'; return true; }
  return false;
}
