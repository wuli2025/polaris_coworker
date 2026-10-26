// No credentials required. Safe deployment smoke test from outside the server.
import assert from 'node:assert/strict';
const base = process.argv[2] ?? 'https://geo.43.156.236.227.sslip.io/polaris-ai';
const report = { checked_at: new Date().toISOString(), base, unauthorized: [], cors: [] };
const request = (path, options = {}) => fetch(`${base}${path}`, { ...options, signal: AbortSignal.timeout(15000) });
const health = await request('/v1/health');
assert.equal(health.status, 200); report.health = await health.json();
for (const path of ['/v1/chat', '/v1/images', '/v1/speech']) {
  for (const bad of [false, true]) {
    const r = await request(path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(bad ? { Authorization: 'Bearer invalid' } : {}) }, body: '{}' });
    assert.equal(r.status, 401); await r.arrayBuffer();
    report.unauthorized.push({ path, assertion: bad ? 'invalid' : 'missing', status: r.status });
  }
}
for (const origin of ['https://localhost', 'capacitor://localhost', 'http://localhost']) {
  const r = await request('/v1/chat', { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Headers': 'authorization,content-type', 'Access-Control-Request-Method': 'POST' } });
  assert.equal(r.status, 204); assert.equal(r.headers.get('access-control-allow-origin'), origin);
  report.cors.push({ origin, status: r.status });
}
const rejected = await request('/v1/health', { headers: { Origin: 'https://untrusted.invalid' } });
assert.equal(rejected.status, 403); await rejected.arrayBuffer();
report.disallowed_origin = rejected.status;
console.log(JSON.stringify(report));
