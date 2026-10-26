import { llmUrl } from './config.mjs';

export class HttpError extends Error {
  constructor(status, code, message) { super(message); Object.assign(this, { status, code }); }
}
const bad = message => { throw new HttpError(400, 'invalid_request', message); };

export function chatBody(body, config) {
  if (!(typeof body.input === 'string' && body.input.trim()) && !(Array.isArray(body.input) && body.input.length)) bad('input must be a string or Responses input array');
  const result = { model: config.model, input: body.input, store: false, stream: body.stream ?? true };
  if (typeof result.stream !== 'boolean') bad('stream must be boolean');
  if (body.instructions !== undefined) {
    if (typeof body.instructions !== 'string') bad('instructions must be a string');
    result.instructions = body.instructions;
  }
  for (const [key, max] of [['temperature', 2], ['top_p', 1]]) {
    if (body[key] !== undefined) {
      if (typeof body[key] !== 'number' || body[key] < 0 || body[key] > max) bad(`Invalid ${key}`);
      result[key] = body[key];
    }
  }
  const tokens = body.max_output_tokens ?? Math.min(1024, config.maxOutput);
  if (!Number.isInteger(tokens) || tokens < 16 || tokens > config.maxOutput) bad(`max_output_tokens must be 16..${config.maxOutput}`);
  result.max_output_tokens = tokens;
  if (body.reasoning !== undefined) {
    if (!['none', 'minimal', 'low', 'medium', 'high', 'xhigh'].includes(body.reasoning?.effort)) bad('Invalid reasoning.effort');
    result.reasoning = { effort: body.reasoning.effort };
  }
  // Do not accept arbitrary tools, URLs, model overrides, or stored response IDs.
  for (const field of Object.keys(body)) if (!['input', 'stream', 'instructions', 'max_output_tokens', 'temperature', 'top_p', 'reasoning'].includes(field)) bad(`Unsupported chat field: ${field.slice(0, 40)}`);
  return result;
}
export function imageBody(body, config) {
  if (typeof body.prompt !== 'string' || !body.prompt.trim() || body.prompt.length > 4000) bad('prompt must be 1..4000 characters');
  if (config.imagesMode === 'responses') return { model: config.model, input: body.prompt, tools: [{ type: 'image_generation' }], tool_choice: { type: 'image_generation' }, store: false };
  const size = body.size ?? '1024x1024';
  if (!['1024x1024', '1536x1024', '1024x1536'].includes(size)) bad('Unsupported image size');
  return { model: config.imageModel, prompt: body.prompt, n: 1, size, quality: 'low' };
}
export function speechBody(body, config) {
  if (typeof body.text !== 'string' || !body.text.trim() || body.text.length > 2000) bad('text must be 1..2000 characters');
  const voice = body.voice_id ?? config.ttsVoice;
  if (typeof voice !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(voice)) bad('Invalid voice_id');
  const speed = body.speed ?? 1;
  if (typeof speed !== 'number' || speed < 0.5 || speed > 2) bad('speed must be 0.5..2');
  return { model: config.ttsModel, text: body.text, stream: false, voice_setting: { voice_id: voice, speed, vol: 1, pitch: 0 }, audio_setting: { sample_rate: 32000, bitrate: 128000, format: 'mp3', channel: 1 }, output_format: 'hex' };
}
export function postUpstream(config, path, body, signal, fetchFn = fetch) {
  return fetchFn(llmUrl(config.baseUrl, path), { method: 'POST', redirect: 'error', signal, headers: { Authorization: `Bearer ${config.apiKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}
export function postSpeech(config, body, signal, fetchFn = fetch) {
  return fetchFn('https://api.minimaxi.com/v1/t2a_v2', { method: 'POST', redirect: 'error', signal, headers: { Authorization: `Bearer ${config.ttsKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}
export async function boundedJson(response, max = 24 * 1024 * 1024) {
  let size = 0;
  const chunks = [];
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > max) throw new HttpError(502, 'upstream_response_too_large', 'Upstream response exceeds the gateway limit');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new HttpError(502, 'invalid_upstream_response', 'Upstream returned invalid JSON'); }
}
