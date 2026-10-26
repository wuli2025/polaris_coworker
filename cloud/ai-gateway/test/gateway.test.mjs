import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { createGateway } from '../src/gateway.mjs';
import { verifyAssertion } from '../src/auth.mjs';
import { token, rawKey } from './fixtures.mjs';
import { llmUrl } from '../src/config.mjs';

async function fixture(t, overrides = {}, fetchFn = async () => Response.json({ output: [] })) {
  const config = { model: 'fixed-model', apiKey: 'server-secret', baseUrl: 'https://upstream.invalid', maxBody: 1024, rate: 30, perUid: 2, concurrent: 64, timeout: 1000, maxOutput: 4096, imagesMode: 'disabled', imagesReason: 'Images unavailable', ttsEnabled: false, ttsReason: 'TTS unavailable', ...overrides };
  const logs = [];
  const server = createGateway({ config, keys: { ready: () => true, verify: async value => verifyAssertion(value, rawKey) }, fetchFn, log: v => logs.push(v) });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const url = `http://127.0.0.1:${server.address().port}`;
  const post = (path, body, assertion = token(), headers = {}) => fetch(`${url}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(assertion ? { Authorization: `Bearer ${assertion}` } : {}), ...headers }, body: JSON.stringify(body) });
  return { url, post, logs };
}
test('health, all protected routes, CORS and no upstream use without a valid assertion', async t => {
  let calls = 0;
  const f = await fixture(t, {}, async () => { calls++; return Response.json({}); });
  assert.equal((await fetch(`${f.url}/v1/health`)).status, 200);
  for (const path of ['/v1/chat', '/v1/images', '/v1/speech']) for (const assertion of ['', 'bad']) assert.equal((await f.post(path, {}, assertion)).status, 401);
  for (const origin of ['https://localhost', 'capacitor://localhost', 'http://localhost']) {
    const r = await fetch(`${f.url}/v1/chat`, { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Headers': 'authorization,content-type' } });
    assert.equal(r.status, 204); assert.equal(r.headers.get('access-control-allow-origin'), origin);
  }
  assert.equal((await f.post('/v1/chat', {}, token(), { Origin: 'https://evil.invalid' })).status, 403);
  assert.equal(calls, 0);
});
test('SSE is delivered before upstream finishes; fixed model, store:false, no prompt logging', async t => {
  let finish, upstreamOptions;
  const first = 'event: response.output_text.delta\ndata: {"delta":"OK"}\n\n';
  const f = await fixture(t, {}, async (_url, options) => {
    upstreamOptions = options;
    return new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(first)); finish = () => { c.enqueue(new TextEncoder().encode('event: response.completed\ndata: {}\n\n')); c.close(); }; } }), { headers: { 'Content-Type': 'text/event-stream' } });
  });
  const r = await f.post('/v1/chat', { input: 'private-prompt' });
  const reader = r.body.getReader(); const chunk = await reader.read();
  assert.equal(new TextDecoder().decode(chunk.value), first);
  finish(); while (!(await reader.read()).done) {}
  const payload = JSON.parse(upstreamOptions.body);
  assert.equal(payload.model, 'fixed-model'); assert.equal(payload.store, false);
  assert.equal(upstreamOptions.headers.Authorization, 'Bearer server-secret');
  assert.ok(!JSON.stringify(f.logs).includes('private-prompt'));
});
test('body cap (length and chunked), per-uid limits, prohibited forwarding and capability errors', async t => {
  const f = await fixture(t, { rate: 5 });
  assert.equal((await f.post('/v1/chat', { input: 'x'.repeat(2048) })).status, 413);
  const chunkedStatus = await new Promise((resolve, reject) => {
    const req = http.request(`${f.url}/v1/chat`, { method: 'POST', headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json', 'Transfer-Encoding': 'chunked' } }, r => { r.resume(); resolve(r.statusCode); });
    req.on('error', reject); req.write('{"input":"'); req.end('x'.repeat(2048) + '"}');
  });
  assert.equal(chunkedStatus, 413);
  assert.equal((await f.post('/v1/chat', { input: 'test', model: 'override' })).status, 400);
  assert.equal((await f.post('/v1/images', { prompt: 'test' })).status, 503);
  assert.equal((await f.post('/v1/speech', { text: 'test' })).status, 503);
  assert.equal((await f.post('/v1/chat', { input: 'test' })).status, 429);
  assert.equal((await f.post('/v1/chat', { input: 'test', stream: false }, token({ uid: 'uid-2' }))).status, 200);
});
test('upstream error bodies are not returned or logged', async t => {
  const f = await fixture(t, {}, async () => new Response('server-secret private-prompt', { status: 403 }));
  const r = await f.post('/v1/chat', { input: 'private-prompt' });
  assert.equal(r.status, 502); const text = await r.text();
  assert.ok(!text.includes('server-secret')); assert.ok(!text.includes('private-prompt')); assert.ok(!JSON.stringify(f.logs).includes('private-prompt'));
});
test('disconnect cancels upstream and releases the per-uid concurrency slot', async t => {
  let cancelled;
  const observed = new Promise(resolve => { cancelled = resolve; });
  const f = await fixture(t, { perUid: 1 }, async (_url, options) => {
    options.signal.addEventListener('abort', cancelled, { once: true });
    return new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('data: {}\n\n')); } }), { headers: { 'Content-Type': 'text/event-stream' } });
  });
  const r = await f.post('/v1/chat', { input: 'test' });
  assert.equal((await f.post('/v1/chat', { input: 'test' })).status, 429);
  await r.body.cancel();
  await Promise.race([observed, new Promise((_, reject) => { const timer = setTimeout(() => reject(new Error('Upstream was not cancelled')), 2000); timer.unref(); })]);
  // Client close and pipeline completion run in adjacent event-loop turns.
  await new Promise(resolve => setImmediate(resolve));
  const next = await f.post('/v1/images', { prompt: 'test' });
  assert.equal(next.status, 503);
});
test('upstream timeout returns a safe 504 before streaming starts', async t => {
  const f = await fixture(t, { timeout: 50 }, async (_url, options) => new Promise((_, reject) => options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true })));
  assert.equal((await f.post('/v1/chat', { input: 'test' })).status, 504);
});
test('speech converts audio only and maps business errors; images require actual output', async t => {
  let success = false;
  const f = await fixture(t, { ttsEnabled: true, ttsKey: 'tts-secret', ttsModel: 'speech-02-turbo', ttsVoice: 'female-shaonv', imagesMode: 'responses' }, async url => url.includes('t2a_v2') ? Response.json(success ? { base_resp: { status_code: 0 }, data: { audio: '494433' } } : { base_resp: { status_code: 1008, status_msg: 'secret' } }) : Response.json({ output: [{ type: 'image_generation_call', result: 'aW1hZ2U=' }] }));
  assert.equal((await f.post('/v1/speech', { text: 'test' })).status, 502);
  success = true; const r = await f.post('/v1/speech', { text: 'test' });
  assert.equal(r.headers.get('content-type'), 'audio/mpeg'); assert.equal(await r.text(), 'ID3');
  const image = await f.post('/v1/images', { prompt: 'test' }); assert.equal((await image.json()).data[0].b64_json, 'aW1hZ2U=');
  assert.equal(llmUrl('https://example.com/v1/', 'responses'), 'https://example.com/v1/responses');
});
