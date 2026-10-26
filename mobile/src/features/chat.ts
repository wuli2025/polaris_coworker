import { computed, reactive, ref } from 'vue';
import { invoke, listen, onWsStatus } from '../core/net';
import { active, connected } from '../core/connect';
import { account } from '../core/account';
import { loadConv, listConvs, saveConv, type ConvMeta } from './convs';
import { errorText } from './feedback';
export interface Bubble {
  role: 'user' | 'assistant' | 'tool' | 'error'; text: string; at: number;
  tool?: string; artifacts?: string[]; reasoning?: string;
}
export interface Project { id: string; name: string; work_dir?: string | null }
export interface Conversation extends ConvMeta { project?: string; projectId?: string; cached?: boolean }
export type RunState = 'idle' | 'sending' | 'running' | 'stopping' | 'stopped' | 'unknown' | 'error';
export interface ChatSession {
  host: string; id: string; title: string; projectId: string; project: string; messages: Bubble[];
  state: RunState; reqId: string | null; stopRequested: boolean; error: string; loading: boolean;
  draft: string; attachments: string[]; revision: number;
}
interface StreamEvent { kind: 'delta' | 'tool' | 'artifact' | 'error' | 'done'; conversationId?: string; text?: string; tool?: string }
export const sessions = reactive<Record<string, ChatSession>>({});
export const currentId = ref('');
export const hostId = ref('');
export const projects = ref<Project[]>([]);
export const conversations = ref<Conversation[]>([]);
export const listLoading = ref(false), listError = ref('');
export const wsOnline = ref(false);
export const currentSession = computed(() => sessions[key(hostId.value, currentId.value)]);
const key = (host: string, id: string) => `${host}/${id}`;
let epoch = 0, listGeneration = 0;
let offStream: (() => void) | undefined, offStatus: (() => void) | undefined;
const saveTimers = new Map<string, ReturnType<typeof setTimeout>>();
const deltaBuffers = new Map<string, { session: ChatSession; text: string }>();
let deltaTimer: ReturnType<typeof setTimeout> | undefined;
const draftKey = (s: ChatSession) => `polaris.v2.draft.${account.value?.uid}.${s.host}.${s.id}`;
export function saveDraft(s: ChatSession) {
  try {
    if (s.draft || s.attachments.length) localStorage.setItem(draftKey(s), JSON.stringify({ text: s.draft, attachments: s.attachments }));
    else localStorage.removeItem(draftKey(s));
  } catch { /* Drafts remain available in memory if storage is full. */ }
}
function sessionFor(host: string, id: string): ChatSession {
  const k = key(host, id);
  if (!sessions[k]) {
    const owner = conversations.value.find(c => c.id === id);
    let draft: { text?: string; attachments?: string[] } = {};
    try { draft = JSON.parse(localStorage.getItem(`polaris.v2.draft.${account.value?.uid}.${host}.${id}`) ?? '{}'); } catch { /* empty */ }
    sessions[k] = {
      host, id, title: owner?.title ?? '新会话', projectId: owner?.projectId ?? '', project: owner?.project ?? '',
      messages: loadConv(host, id), state: 'idle', reqId: null, stopRequested: false, error: '', loading: false,
      draft: draft.text ?? '', attachments: draft.attachments ?? [], revision: 0,
    };
  }
  return sessions[k];
}
function persist(s: ChatSession) {
  saveConv(s.host, s.id, s.title, s.messages);
  if (hostId.value !== s.host || !s.messages.length) return;
  const old = conversations.value.find(c => c.id === s.id);
  conversations.value = [{ ...old, id: s.id, title: s.title, at: Date.now(), projectId: s.projectId, project: s.project }, ...conversations.value.filter(c => c.id !== s.id)];
}
function scheduleSave(s: ChatSession) {
  const k = key(s.host, s.id);
  if (!saveTimers.has(k)) saveTimers.set(k, setTimeout(() => { saveTimers.delete(k); persist(s); }, 800));
}
function flushDeltas() {
  if (deltaTimer) clearTimeout(deltaTimer);
  deltaTimer = undefined;
  for (const { session: s, text } of deltaBuffers.values()) {
    const last = s.messages[s.messages.length - 1];
    if (last?.role === 'assistant') last.text += text;
    else s.messages.push({ role: 'assistant', text, at: Date.now() });
    scheduleSave(s);
  }
  deltaBuffers.clear();
}
export function flushChat() {
  flushDeltas();
  for (const t of saveTimers.values()) clearTimeout(t);
  saveTimers.clear();
  for (const s of Object.values(sessions)) { persist(s); saveDraft(s); }
}
export function detachChat() {
  epoch++; listGeneration++; offStream?.(); offStatus?.(); offStream = offStatus = undefined;
  wsOnline.value = false; listLoading.value = false; flushChat();
  for (const s of Object.values(sessions)) if (['sending', 'running', 'stopping'].includes(s.state)) s.state = 'unknown';
}
export function resetChat() {
  detachChat(); Object.keys(sessions).forEach(k => delete sessions[k]);
  hostId.value = ''; currentId.value = ''; conversations.value = []; projects.value = []; listError.value = '';
}
/** Select the cache before connecting, so a failed switch never leaves the previous host's UI visible. */
export function prepareHost(host: string) {
  if (host === hostId.value) return;
  detachChat(); hostId.value = host; currentId.value = '';
  conversations.value = listConvs(host).map(c => ({ ...c, cached: true }));
  projects.value = []; listError.value = '';
}
export function attachChat(host: string) {
  prepareHost(host);
  detachChat();
  hostId.value = host;
  const gen = epoch;
  offStatus = onWsStatus(ok => {
    if (gen !== epoch) return;
    wsOnline.value = ok;
    if (!ok) for (const s of Object.values(sessions)) {
      if (s.host === host && ['sending', 'running', 'stopping'].includes(s.state)) s.state = 'unknown';
    }
    else { void refreshConversations(); if (currentSession.value?.messages.length) void loadMessages(currentSession.value); }
  });
  offStream = listen<StreamEvent>('chat:stream', ev => {
    if (gen !== epoch || !connected.value || active.value?.nodeId !== host) return;
    // Old events can omit conversationId. Only assign them when there is one unambiguous run.
    const running = Object.values(sessions).filter(s => s.host === host && ['sending', 'running', 'stopping', 'unknown'].includes(s.state));
    const id = ev.conversationId || (running.length === 1 ? running[0].id : '');
    if (!id) return;
    const s = sessionFor(host, id); s.revision++;
    if (ev.kind === 'delta') {
      if (s.state !== 'stopping') s.state = 'running';
      const k = key(host, id), pending = deltaBuffers.get(k);
      if (pending) pending.text += ev.text ?? ''; else deltaBuffers.set(k, { session: s, text: ev.text ?? '' });
      if (!deltaTimer) deltaTimer = setTimeout(flushDeltas, 40);
      return;
    }
    flushDeltas();
    if (ev.kind === 'tool') {
      if (s.state !== 'stopping') s.state = 'running';
      s.messages.push({ role: 'tool', tool: ev.tool, text: ev.text || `调用工具：${ev.tool || '工具'}`, at: Date.now() });
    } else if (ev.kind === 'artifact' && ev.text) {
      let target = [...s.messages].reverse().find(m => m.role === 'assistant');
      if (!target) { s.messages.push({ role: 'assistant', text: '', at: Date.now(), artifacts: [] }); target = s.messages[s.messages.length - 1]; }
      const artifacts = target.artifacts ??= [];
      if (!artifacts.includes(ev.text)) artifacts.push(ev.text);
    } else if (ev.kind === 'error') {
      // 后端总会在 error 之后补一个 done，终态以 done 为准。ToolFailed 只是某次工具失败，
      // Agent 往往自己恢复继续跑；这里清 reqId 会让「停止」失效，还会放用户在本轮结束前再发。
      const text = ev.text || '执行出错';
      s.messages.push({ role: 'error', text, at: Date.now() });
      if (!text.startsWith('ToolFailed')) s.error = text;
    } else if (ev.kind === 'done') {
      s.state = s.stopRequested ? 'stopped' : s.error ? 'error' : 'idle'; s.reqId = null; s.stopRequested = false; void refreshConversations();
    }
    scheduleSave(s);
  });
  void refreshConversations();
}
export async function refreshConversations() {
  if (!connected.value || hostId.value !== active.value?.nodeId) return;
  const gen = ++listGeneration, host = hostId.value;
  listLoading.value = true;
  try {
    const ps = (await invoke<Project[]>('conv_list_projects')) ?? [];
    if (gen !== listGeneration || host !== hostId.value || !connected.value) return;
    const results = await Promise.allSettled(ps.map(async p => {
      const cs = await invoke<Array<{ id: string; title: string; updated_at: number }>>('conv_list_conversations', { projectId: p.id });
      return (cs ?? []).map(c => ({ id: c.id, title: c.title || '未命名会话', at: c.updated_at, project: p.name, projectId: p.id }));
    }));
    if (gen !== listGeneration || host !== hostId.value) return;
    projects.value = ps;
    const merged = new Map<string, Conversation>(listConvs(host).map(c => [c.id, { ...c, cached: true }]));
    for (const r of results) if (r.status === 'fulfilled') for (const c of r.value) merged.set(c.id, c);
    conversations.value = [...merged.values()].sort((a, b) => normalizeTime(b.at) - normalizeTime(a.at)).slice(0, 120);
    const failed = results.find(r => r.status === 'rejected');
    listError.value = failed?.status === 'rejected' ? errorText(failed.reason) : '';
  } catch (e) { if (gen === listGeneration) listError.value = errorText(e); }
  finally { if (gen === listGeneration) listLoading.value = false; }
}
function normalizeTime(n: number) { return n < 1e12 ? n * 1000 : n; }
export function newConversation(project?: Project) {
  const id = `m-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const s = sessionFor(hostId.value, id);
  s.projectId = project?.id ?? ''; s.project = project?.name ?? ''; currentId.value = id;
}
export async function openConversation(id: string) {
  currentId.value = id; const s = sessionFor(hostId.value, id);
  const owner = conversations.value.find(c => c.id === id);
  if (owner) { s.title = owner.title; s.projectId = owner.projectId ?? s.projectId; s.project = owner.project ?? s.project; }
  if (!['sending', 'running', 'stopping'].includes(s.state)) await loadMessages(s);
}
export async function loadMessages(s: ChatSession) {
  if (!connected.value || s.host !== hostId.value || s.loading) return;
  const gen = epoch, revision = s.revision; s.loading = true; s.error = '';
  try {
    const ms = await invoke<Array<{ role: string; content: string; created_at: number }>>('conv_get_messages', { conversationId: s.id });
    if (gen !== epoch || s.revision !== revision || !ms?.length) return;
    const old = s.messages, matched = new Set<Bubble>();
    s.messages = ms.map(m => {
      const role: Bubble['role'] = m.role === 'user' ? 'user' : m.role === 'tool' ? 'tool' : m.role === 'error' ? 'error' : 'assistant';
      const cached = old.find(b => !matched.has(b) && b.role === role && b.text === m.content);
      if (cached) matched.add(cached);
      return { role, text: m.content, at: m.created_at, artifacts: cached?.artifacts };
    });
    const oldArtifacts = old.filter(m => m.role === 'assistant' && !matched.has(m)).flatMap(m => m.artifacts ?? []);
    const last = [...s.messages].reverse().find(m => m.role === 'assistant');
    if (last && oldArtifacts.length) last.artifacts = [...new Set([...(last.artifacts ?? []), ...oldArtifacts])];
    scheduleSave(s);
  } catch (e) { if (gen === epoch) s.error = errorText(e); }
  finally { s.loading = false; }
}
export interface SendOptions { providerId?: string; skillIds?: string[]; workMode?: string }
export function busy(s: ChatSession) { return ['sending', 'running', 'stopping'].includes(s.state); }
export async function sendMessage(s: ChatSession, opts: SendOptions): Promise<boolean> {
  const text = s.draft.trim();
  if (!text || busy(s) || s.state === 'unknown' || !connected.value || !wsOnline.value || s.host !== hostId.value) return false;
  const gen = epoch, attachments = [...s.attachments];
  const valid = () => gen === epoch && connected.value && s.host === hostId.value;
  s.state = 'sending'; s.error = ''; s.stopRequested = false;
  try {
    if (s.projectId && s.id.startsWith('m-')) {
      const c = await invoke<{ id: string }>('conv_create_conversation', { projectId: s.projectId });
      if (!valid()) return false;
      if (!c?.id) throw new Error('电脑没有返回新会话');
      const oldId = s.id; localStorage.removeItem(draftKey(s));
      delete sessions[key(s.host, oldId)]; s.id = c.id; sessions[key(s.host, s.id)] = s;
      if (currentId.value === oldId) currentId.value = s.id;
      saveDraft(s);
    }
    if (s.stopRequested) { s.state = 'stopped'; s.stopRequested = false; return false; }
    if (attachments.length) await invoke('chat_attach_files', { conversationId: s.id, paths: attachments });
    if (!valid()) return false;
    if (s.stopRequested) { s.state = 'stopped'; s.stopRequested = false; return false; }
    s.messages.push({ role: 'user', text, artifacts: attachments.length ? attachments : undefined, at: Date.now() });
    s.title = s.title === '新会话' ? text.slice(0, 40) : s.title; s.revision++; scheduleSave(s);
    const args: Record<string, unknown> = { prompt: text, conversationId: s.id, permissionMode: 'auto_current' };
    if (opts.workMode && opts.workMode !== 'fast') args.workMode = opts.workMode;
    if (opts.providerId && opts.providerId !== 'auto') args.providerId = opts.providerId;
    if (opts.skillIds?.length) args.skillIds = opts.skillIds;
    const rid = await invoke<string>('chat_send', { args });
    // Never cancel because of navigation. Cancellation is an explicit user action only.
    if (!valid()) {
      // Keep the old host's ID for an explicit stop after reconnecting.
      if (typeof rid === 'string' && (s.state as RunState) === 'unknown') s.reqId = rid;
      return false;
    }
    s.draft = ''; s.attachments = []; saveDraft(s);
    if (['sending', 'running', 'stopping', 'unknown'].includes(s.state)) {
      s.reqId = typeof rid === 'string' ? rid : null;
      if (s.stopRequested && s.reqId) await cancelRun(s);
      else if (s.state === 'sending') s.state = 'running';
    }
    return true;
  } catch (e) {
    if (valid()) { s.error = errorText(e); s.state = 'error'; s.stopRequested = false; scheduleSave(s); }
    return false;
  }
}
async function cancelRun(s: ChatSession) {
  if (!s.reqId) return;
  const gen = epoch; s.state = 'stopping';
  try {
    await invoke('chat_cancel', { reqId: s.reqId });
    if (gen !== epoch) return;
    flushDeltas(); s.state = 'stopped'; s.reqId = null; s.stopRequested = false; scheduleSave(s);
  } catch (e) {
    if (gen === epoch) { s.error = errorText(e); s.state = wsOnline.value ? 'running' : 'unknown'; s.stopRequested = false; }
  }
}
export async function stopRun(s: ChatSession) {
  if (!connected.value || s.host !== hostId.value || s.state === 'stopping') return;
  s.stopRequested = true;
  if (s.reqId) await cancelRun(s);
  else if (s.state === 'sending') s.state = 'stopping';
  else { s.stopRequested = false; s.error = '没有可用的执行标识，请在电脑上确认任务状态'; }
}
