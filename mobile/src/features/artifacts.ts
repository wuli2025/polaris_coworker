import { ref } from 'vue';
export type ArtifactKind = 'image' | 'video' | 'audio' | 'html' | 'md' | 'text' | 'other';
export const previewPath = ref<string | null>(null);
export function openPreview(path: string) { previewPath.value = path; }
export function closePreview() { previewPath.value = null; }
export function baseName(path: string) { return path.split(/[\\/]/).pop() || path; }
export function fileKind(path: string): ArtifactKind {
  const ext = baseName(path).split('.').pop()?.toLowerCase() ?? '';
  if (['html', 'htm', 'svg'].includes(ext)) return 'html';
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'ico', 'avif'].includes(ext)) return 'image';
  if (['mp4', 'webm', 'mov', 'm4v'].includes(ext)) return 'video';
  if (['mp3', 'wav', 'm4a', 'ogg', 'flac', 'aac'].includes(ext)) return 'audio';
  if (['md', 'markdown'].includes(ext)) return 'md';
  if (['txt', 'log', 'json', 'jsonl', 'js', 'ts', 'tsx', 'jsx', 'py', 'rs', 'css', 'csv', 'yml', 'yaml', 'toml', 'xml', 'sh', 'vue', 'sql', 'ini', 'conf', 'go', 'ps1'].includes(ext)) return 'text';
  return 'other';
}
export function artifactIcon(path: string) { return ({ image: 'image', video: 'play', audio: 'mic', html: 'globe', md: 'doc', text: 'doc', other: 'doc' })[fileKind(path)]; }
