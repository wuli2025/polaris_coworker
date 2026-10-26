import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { AuthError, AuthorityUnavailable } from './auth.mjs';
import { HttpError, chatBody, imageBody, speechBody, postUpstream, postSpeech, boundedJson } from './upstream.mjs';

const origins = new Set(['https://localhost', 'capacitor://localhost', 'http://localhost']);
const paths = new Set(['/v1/chat', '/v1/images', '/v1/speech', '/v1/health']);
const json = (res, status, body) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(body)); };

class Limits {
  constructor(config) { this.config = config; this.users = new Map(); this.active = 0; }
  enter(uid) {
    const now = Date.now();
    for (const [key, v] of this.users) if (v.reset <= now && !v.active) this.users.delete(key);
    let v = this.users.get(uid);
    if (!v) {
      if (this.users.size >= 10000) throw new HttpError(503, 'busy', 'Gateway is busy');
      v = { count: 0, active: 0, reset: now + 60000 }; this.users.set(uid, v);
    }
    if (v.reset <= now) { v.count = 0; v.reset = now + 60000; }
    if (v.count >= this.config.rate || v.active >= this.config.perUid || this.active >= this.config.concurrent) throw new HttpError(429, 'rate_limited', 'Too many requests; retry in 60 seconds');
    v.count++; v.active++; this.active++;
    return () => { v.active--; this.active--; };
  }
}
async function readBody(req, max) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) throw new HttpError(415, 'invalid_content_type', 'Use application/json');
  if (req.headers['content-encoding'] && req.headers['content-encoding'] !== 'identity') throw new HttpError(415, 'invalid_encoding', 'Compressed bodies are not supported');
  if (Number(req.headers['content-length']) > max) throw new HttpError(413, 'body_too_large', 'Request body is too large');
  // destroyOnReturn:false keeps the socket open long enough to return a 413.
  const chunks = []; let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > max) throw new HttpError(413, 'body_too_large', 'Request body is too large');
    chunks.push(chunk);
  }
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new HttpError(400, 'invalid_json', 'Invalid JSON'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'invalid_json', 'Expected a JSON object');
  return body;
}
async function checkUpstream(r) {
  if (!r.ok) {
    await r.body?.cancel();
    throw new HttpError(r.status === 429 ? 429 : 502, 'upstream_rejected', `Upstream rejected the request (HTTP ${r.status})`);
  }
}
export function createGateway({ config, keys, fetchFn = fetch, log = () => {} }) {
  const limits = new Limits(config);
  const server = http.createServer({ maxHeaderSize: 24576, requestTimeout: 30000, headersTimeout: 10000, keepAliveTimeout: 5000 }, async (req, res) => {
    const started = Date.now(), id = randomUUID();
    const path = req.url?.split('?')[0];
    res.setHeader('X-Request-Id', id);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Vary', 'Origin');
    const abort = new AbortController();
    const closed = () => { if (!res.writableFinished) abort.abort(); };
    req.once('aborted', () => abort.abort());
    res.once('close', closed);
    let release = () => {};
    try {
      const origin = req.headers.origin;
      if (origin && !origins.has(origin)) throw new HttpError(403, 'origin_denied', 'Origin is not allowed');
      if (origin) res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Expose-Headers', 'X-Request-Id, Retry-After');
      if (!paths.has(path)) throw new HttpError(404, 'not_found', 'Unknown endpoint');
      if (req.method === 'OPTIONS') {
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
        res.setHeader('Access-Control-Max-Age', '600');
        res.writeHead(204); res.end(); return;
      }
      if (path === '/v1/health' && req.method === 'GET') {
        const ready = keys.ready();
        json(res, ready ? 200 : 503, { status: ready ? 'ok' : 'degraded', service: 'polaris-ai', auth: ready ? 'ready' : 'unavailable', capabilities: { chat: 'responses', images: config.imagesMode, speech: config.ttsEnabled ? 'minimax' : 'disabled' } }); return;
      }
      if (req.method !== 'POST' || path === '/v1/health') throw new HttpError(405, 'method_not_allowed', 'Method not allowed');
      const match = /^Bearer ([^\s]+)$/i.exec(req.headers.authorization ?? '');
      if (!match) throw new AuthError();
      const claims = await keys.verify(match[1]);
      release = limits.enter(claims.uid);
      const body = await readBody(req, config.maxBody);
      const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(config.timeout)]);
      if (path === '/v1/chat') {
        const payload = chatBody(body, config);
        const upstream = await postUpstream(config, 'responses', payload, signal, fetchFn);
        await checkUpstream(upstream);
        if (payload.stream) {
          if (!upstream.headers.get('content-type')?.includes('text/event-stream')) {
            await upstream.body?.cancel(); throw new HttpError(502, 'invalid_upstream_stream', 'Upstream did not return SSE');
          }
          res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'X-Accel-Buffering': 'no' });
          res.flushHeaders();
          await pipeline(Readable.fromWeb(upstream.body), res, { signal });
        } else json(res, 200, await boundedJson(upstream));
      } else if (path === '/v1/images') {
        if (config.imagesMode === 'disabled') throw new HttpError(503, 'images_unavailable', config.imagesReason);
        const upstream = await postUpstream(config, config.imagesMode === 'responses' ? 'responses' : 'images/generations', imageBody(body, config), signal, fetchFn);
        await checkUpstream(upstream);
        const data = await boundedJson(upstream);
        if (config.imagesMode === 'responses') {
          const images = data.output?.filter(x => x.type === 'image_generation_call' && x.result).map(x => ({ b64_json: x.result })) ?? [];
          if (!images.length) throw new HttpError(502, 'no_image', 'Upstream returned no generated image');
          json(res, 200, { data: images });
        } else {
          if (!data.data?.some(x => x.b64_json || x.url)) throw new HttpError(502, 'no_image', 'Upstream returned no generated image');
          json(res, 200, data);
        }
      } else {
        if (!config.ttsEnabled || !config.ttsKey) throw new HttpError(503, 'speech_unavailable', config.ttsReason);
        const upstream = await postSpeech(config, speechBody(body, config), signal, fetchFn);
        await checkUpstream(upstream);
        const data = await boundedJson(upstream);
        if (data.base_resp?.status_code !== 0) throw new HttpError(502, 'minimax_tts_rejected', `MiniMax TTS rejected the request (code ${Number(data.base_resp?.status_code) || 'unknown'}); check TTS permission and balance`);
        const hex = data.data?.audio;
        if (typeof hex !== 'string' || !/^(?:[a-fA-F0-9]{2})+$/.test(hex)) throw new HttpError(502, 'invalid_audio', 'MiniMax returned no audio');
        res.writeHead(200, { 'Content-Type': 'audio/mpeg' }); res.end(Buffer.from(hex, 'hex'));
      }
    } catch (error) {
      if (!res.headersSent && !res.destroyed) {
        const status = error instanceof AuthError ? 401 : error instanceof AuthorityUnavailable ? 503 : error instanceof HttpError ? error.status : error?.name === 'TimeoutError' ? 504 : 502;
        const code = error instanceof AuthError ? 'invalid_assertion' : error instanceof AuthorityUnavailable ? 'authority_unavailable' : error instanceof HttpError ? error.code : 'upstream_unavailable';
        if (status === 401) res.setHeader('WWW-Authenticate', 'Bearer');
        if (status === 429) res.setHeader('Retry-After', '60');
        if (!req.complete) { res.setHeader('Connection', 'close'); res.once('finish', () => req.destroy()); }
        json(res, status, { error: { code, message: error instanceof HttpError ? error.message : status === 401 ? 'A valid Polaris account assertion is required' : 'Service temporarily unavailable', request_id: id } });
      } else if (!res.destroyed) res.destroy();
    } finally {
      release();
      // Never log authorization, upstream errors/bodies, query strings, uid or prompt.
      log({ event: 'request', id, path: paths.has(path) ? path : 'unknown', status: res.statusCode, duration_ms: Date.now() - started });
    }
  });
  server.maxConnections = 256;
  server.setTimeout(150000, socket => socket.destroy());
  return server;
}
