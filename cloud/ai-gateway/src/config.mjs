export function configFromEnv(env = process.env) {
  function integer(name, fallback, min, max) {
    const value = Number(env[name] ?? fallback);
    if (!Number.isInteger(value) || value < min || value > max) throw new Error(`Invalid ${name}`);
    return value;
  }
  if (env.LLM_WIRE_API !== 'responses') throw new Error('LLM_WIRE_API must be responses');
  const base = new URL(env.LLM_BASE_URL);
  if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash) throw new Error('LLM_BASE_URL must be an HTTPS base URL');
  if (!env.LLM_API_KEY || !env.LLM_MODEL) throw new Error('Missing LLM configuration');
  const imagesMode = env.IMAGES_MODE ?? 'disabled';
  if (!['disabled', 'generations', 'responses'].includes(imagesMode)) throw new Error('Invalid IMAGES_MODE');
  return {
    port: integer('PORT', 8788, 1, 65535), baseUrl: base.href, apiKey: env.LLM_API_KEY, model: env.LLM_MODEL,
    authorityUrl: env.AUTHORITY_URL ?? 'http://106.53.205.254:8080/api/account/pubkey', pinnedKey: env.AUTHORITY_PUBLIC_KEY,
    refreshMs: integer('AUTHORITY_REFRESH_MS', 300000, 1000, 86400000), maxStaleMs: integer('AUTHORITY_MAX_STALE_MS', 86400000, 1000, 604800000),
    maxBody: integer('MAX_BODY_BYTES', 262144, 128, 1048576), rate: integer('RATE_PER_MINUTE', 30, 1, 10000),
    perUid: integer('MAX_CONCURRENT_PER_UID', 2, 1, 32), concurrent: integer('MAX_CONCURRENT', 64, 1, 256),
    timeout: integer('UPSTREAM_TIMEOUT_MS', 120000, 1000, 300000), maxOutput: integer('MAX_OUTPUT_TOKENS', 4096, 16, 32768),
    imagesMode, imageModel: env.IMAGE_MODEL ?? 'gpt-image-1', imagesReason: env.IMAGES_DISABLED_REASON ?? 'Image generation is unavailable for this upstream.',
    ttsEnabled: env.TTS_ENABLED === 'true', ttsKey: env.MINIMAX_API_KEY, ttsModel: env.TTS_MODEL ?? 'speech-02-turbo',
    ttsVoice: env.TTS_VOICE ?? 'female-shaonv', ttsReason: env.TTS_DISABLED_REASON ?? 'This MiniMax key does not have verified TTS access.',
  };
}
export function llmUrl(base, path) {
  const url = base.replace(/\/+$/, '');
  return `${url.endsWith('/v1') ? url : `${url}/v1`}/${path}`;
}
