import { ref } from 'vue';
export const toastText = ref('');
let timer: ReturnType<typeof setTimeout>;
export function toast(text: string) { toastText.value = text; clearTimeout(timer); timer = setTimeout(() => toastText.value = '', 3500); }
export function errorText(e: unknown) { return e instanceof Error ? e.message : String(e); }
/** 设备心跳里报的是 Rust `std::env::consts::OS` 的原始值,给人看要换成正式名称。 */
export function osLabel(os: string | undefined, fallback = ''): string {
  const v = (os ?? '').trim();
  const names: Record<string, string> = {
    windows: 'Windows', macos: 'macOS', linux: 'Linux', android: 'Android', ios: 'iOS',
  };
  return names[v.toLowerCase()] ?? (v || fallback);
}

export function relativeTime(at: number): string {
  if (!at) return '暂无在线记录';
  const date = at < 1e12 ? at * 1000 : at;
  const delta = Math.max(0, Date.now() - date);
  if (delta < 60000) return '刚刚';
  if (delta < 3600000) return `${Math.floor(delta / 60000)} 分钟前`;
  if (delta < 86400000) return `${Math.floor(delta / 3600000)} 小时前`;
  return new Date(date).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}
