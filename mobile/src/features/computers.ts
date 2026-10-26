import { ref } from 'vue';
import { account, listComputers, type Computer } from '../core/account';
import { active, connected, connectTo, disconnect } from '../core/connect';
import { goTab, push, route, stack } from './navigation';
import { errorText } from './feedback';
export const computers = ref<Computer[]>([]);
export const computersLoading = ref(false);
export const computersError = ref('');
export const connecting = ref(false);
let generation = 0;
export async function refreshComputers() {
  const gen = ++generation, owner = account.value?.uid;
  computersLoading.value = true;
  try {
    const list = await listComputers();
    if (gen !== generation || owner !== account.value?.uid) return;
    computers.value = list; computersError.value = '';
  } catch (e) { if (gen === generation && owner === account.value?.uid) computersError.value = errorText(e); }
  finally { if (gen === generation) computersLoading.value = false; }
}
export function resetComputers() { generation++; computers.value = []; computersError.value = ''; computersLoading.value = false; }
export async function chooseComputer(c: Pick<Computer, 'nodeId' | 'name'>, navigate = true) {
  if (connecting.value) return;
  if (connected.value && active.value?.nodeId === c.nodeId && navigate) { goTab('tasks'); return; }
  if (navigate && route.value?.name !== 'connection') push({ name: 'connection' });
  connecting.value = true;
  try {
    // Release the old authenticated channel before starting the exclusive native tunnel.
    await disconnect();
    const ok = await connectTo(c);
    if (ok && navigate && route.value?.name === 'connection') goTab('tasks');
  } finally { connecting.value = false; }
}
export async function cancelConnection() {
  await disconnect();
  if (route.value?.name === 'connection') stack.value.pop();
}
