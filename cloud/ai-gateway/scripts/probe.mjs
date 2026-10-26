// Run inside the gateway container. Reads keys from env, never prints headers,
// tokens, prompts, generated content or raw upstream errors. No public bypass.
import { postUpstream, postSpeech, boundedJson, speechBody } from '../src/upstream.mjs';
const config = { baseUrl: process.env.LLM_BASE_URL, apiKey: process.env.LLM_API_KEY, model: process.env.LLM_MODEL, ttsKey: process.env.MINIMAX_API_KEY, ttsModel: process.env.TTS_MODEL ?? 'speech-02-turbo', ttsVoice: process.env.TTS_VOICE ?? 'female-shaonv' };
const report = { checked_at: new Date().toISOString() };
async function probe(name, call, examine) {
  try {
    const r = await call(AbortSignal.timeout(120000));
    if (!r.ok) {
      const data = await boundedJson(r, 65536).catch(() => ({}));
      report[name] = { ok: false, http_status: r.status, error_code: /^[\w.-]{1,64}$/.test(String(data.error?.code)) ? data.error.code : undefined };
    } else report[name] = { http_status: r.status, ...await examine(r) };
  } catch (e) { report[name] = { ok: false, error: ['TimeoutError', 'AbortError'].includes(e.name) ? e.name : 'connection_or_response_error' }; }
  console.log(JSON.stringify({ [name]: report[name] }));
}
await probe('chat_sse', signal => postUpstream(config, 'responses', { model: config.model, input: 'Reply only OK.', stream: true, store: false, max_output_tokens: 32 }, signal), async r => {
  let buffer = '', delta = false, complete = false, failure = false, bytes = 0;
  for await (const chunk of r.body) {
    bytes += chunk.length; buffer += Buffer.from(chunk).toString('utf8');
    if (bytes > 1024 * 1024) throw new Error('limit');
    delta ||= buffer.includes('response.output_text.delta'); complete ||= buffer.includes('response.completed'); failure ||= buffer.includes('response.failed');
    buffer = buffer.slice(-1024);
  }
  return { ok: delta && complete && !failure, content_type: r.headers.get('content-type'), text_delta: delta, completed: complete, bytes };
});
await probe('images_generations', signal => postUpstream(config, 'images/generations', { model: process.env.IMAGE_MODEL ?? 'gpt-image-1', prompt: 'A small blue circle on a white background.', n: 1, size: '1024x1024', quality: 'low' }, signal), async r => {
  const data = await boundedJson(r); return { ok: !!data.data?.some(x => x.b64_json || x.url), image_count: data.data?.length ?? 0 };
});
if (!report.images_generations.ok) await probe('images_responses', signal => postUpstream(config, 'responses', { model: config.model, input: 'Generate an image: a small blue circle on a white background.', tools: [{ type: 'image_generation' }], tool_choice: { type: 'image_generation' }, stream: false, store: false, max_output_tokens: 128 }, signal), async r => {
  const data = await boundedJson(r); const count = data.output?.filter(x => x.type === 'image_generation_call' && x.result).length ?? 0;
  return { ok: count > 0, image_count: count, response_status: data.status };
});
await probe('minimax_tts', signal => postSpeech(config, speechBody({ text: 'Hello, Polaris.' }, config), signal), async r => {
  const data = await boundedJson(r); const hex = data.data?.audio;
  return { ok: data.base_resp?.status_code === 0 && typeof hex === 'string' && /^(?:[a-fA-F0-9]{2})+$/.test(hex), business_code: data.base_resp?.status_code, audio_bytes: typeof hex === 'string' ? hex.length / 2 : 0 };
});
console.log(JSON.stringify({ report }));
if (!report.chat_sse.ok) process.exitCode = 1;
