// Node 22+, no dependencies. Checks trusted TLS, iroh-relay-v2 negotiation,
// native TLS-exporter Ed25519 authentication and actual A -> B -> A datagrams.
// Protocol reference: iroh-relay 1.0.1/1.0.2 src/protos/{handshake,relay}.rs.
// Usage: node probe.mjs https://geo.43.156.236.227.sslip.io:8443 [connect-ip]
// The optional IP bypasses DNS for a server-local check, never TLS validation.
import tls from 'node:tls';
import dgram from 'node:dgram';
import { once } from 'node:events';
import { generateKeyPairSync, randomBytes, sign, createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const url = new URL(process.argv[2] ?? 'https://geo.43.156.236.227.sslip.io:8443');
const host = process.argv[3] ?? url.hostname;
const sockets = [];
async function client() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const pk = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32);
  const socket = tls.connect({ host, port: Number(url.port || 443), servername: url.hostname, rejectUnauthorized: true });
  sockets.push(socket);
  socket.setTimeout(10000, () => socket.destroy(new Error('relay timeout')));
  await once(socket, 'secureConnect');
  const exported = socket.exportKeyingMaterial(32, 'iroh-relay handshake v1', pk);
  // postcard: [u8;32], serde_bytes signature (one-byte length 64), [u8;16].
  const auth = Buffer.concat([pk, Buffer.from([64]), sign(null, exported.subarray(0, 16), privateKey), exported.subarray(16)]).toString('base64url');
  const wsKey = randomBytes(16).toString('base64');
  const accept = createHash('sha1').update(wsKey + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  let buffer = Buffer.alloc(0), headers = false, failed;
  const queue = [], waiters = [];
  function fail(error) { failed = error; for (const w of waiters.splice(0)) w.reject(error); }
  socket.on('error', fail);
  socket.on('close', () => fail(new Error('relay closed')));
  function send(payload, opcode = 2) {
    assert.ok(payload.length < 126);
    const mask = randomBytes(4), encoded = Buffer.from(payload);
    for (let i = 0; i < encoded.length; i++) encoded[i] ^= mask[i % 4];
    socket.write(Buffer.concat([Buffer.from([128 | opcode, 128 | payload.length]), mask, encoded]));
  }
  socket.on('data', chunk => {
    try {
      buffer = Buffer.concat([buffer, chunk]);
      if (!headers) {
        const end = buffer.indexOf('\r\n\r\n'); if (end < 0) return;
        const header = buffer.subarray(0, end).toString();
        assert.match(header, /^HTTP\/1\.1 101 /);
        const fields = Object.fromEntries(header.split('\r\n').slice(1).map(line => { const i = line.indexOf(':'); return [line.slice(0, i).toLowerCase(), line.slice(i + 1).trim()]; }));
        assert.equal(fields['sec-websocket-protocol'], 'iroh-relay-v2');
        assert.equal(fields['sec-websocket-accept'], accept);
        headers = true; buffer = buffer.subarray(end + 4);
      }
      while (buffer.length >= 2) {
        const opcode = buffer[0] & 15, masked = buffer[1] & 128;
        let length = buffer[1] & 127, offset = 2;
        assert.equal(masked, 0); assert.ok(buffer[0] & 128);
        if (length === 126) { if (buffer.length < 4) return; length = buffer.readUInt16BE(2); offset = 4; }
        assert.notEqual(length, 127);
        if (buffer.length < offset + length) return;
        const frame = buffer.subarray(offset, offset + length); buffer = buffer.subarray(offset + length);
        if (opcode === 9) { send(frame, 10); continue; }
        if (opcode !== 2) continue;
        if (frame[0] === 9) { send(Buffer.concat([Buffer.from([10]), frame.subarray(1)])); continue; }
        if (waiters.length) waiters.shift().resolve(frame); else queue.push(frame);
      }
    } catch (error) { fail(error); socket.destroy(); }
  });
  const next = () => failed ? Promise.reject(failed) : queue.length ? Promise.resolve(queue.shift()) : new Promise((resolve, reject) => waiters.push({ resolve, reject }));
  socket.write(`GET /relay HTTP/1.1\r\nHost: ${url.host}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: ${wsKey}\r\nSec-WebSocket-Protocol: iroh-relay-v2\r\nX-Iroh-Relay-Client-Auth-V1: ${auth}\r\n\r\n`);
  assert.deepEqual(await next(), Buffer.from([2]), 'relay must confirm authenticated endpoint');
  return { pk, send, next };
}
async function udpProbe() {
  const socket = dgram.createSocket('udp4');
  // An unsupported QUIC version elicits a Version Negotiation response. This
  // checks bidirectional UDP reachability, not the full address-discovery flow.
  const dcid = randomBytes(8), scid = randomBytes(8);
  const packet = Buffer.concat([Buffer.from('c00a0a0a0a08', 'hex'), dcid, Buffer.from([8]), scid, Buffer.alloc(1177)]);
  try {
    return await new Promise(resolve => {
      const timer = setTimeout(() => resolve({ reachable: false, reason: 'no UDP reply within 5s' }), 5000);
      socket.on('message', data => {
        if (data.length >= 23 && data.readUInt32BE(1) === 0 && data[5] === 8 && data.subarray(6, 14).equals(scid)) {
          clearTimeout(timer); resolve({ reachable: true, version_negotiation: true });
        }
      });
      socket.on('error', () => { clearTimeout(timer); resolve({ reachable: false, reason: 'UDP socket error' }); });
      socket.send(packet, 7842, host);
    });
  } finally { socket.close(); }
}
const report = { checked_at: new Date().toISOString(), url: url.href, connect_host: host };
try {
  const a = await client(), b = await client();
  const payload = Buffer.from('polaris-relay-probe');
  a.send(Buffer.concat([Buffer.from([4]), b.pk, Buffer.from([0]), payload]));
  assert.deepEqual(await b.next(), Buffer.concat([Buffer.from([6]), a.pk, Buffer.from([0]), payload]));
  b.send(Buffer.concat([Buffer.from([4]), a.pk, Buffer.from([0]), payload]));
  assert.deepEqual(await a.next(), Buffer.concat([Buffer.from([6]), b.pk, Buffer.from([0]), payload]));
  report.tcp = { ok: true, trusted_tls: true, protocol: 'iroh-relay-v2', authenticated_endpoints: 2, datagram_roundtrip: true };
} catch (error) { report.tcp = { ok: false, reason: error.code ?? error.message }; process.exitCode = 1; }
finally { for (const socket of sockets) socket.destroy(); }
report.udp = await udpProbe();
console.log(JSON.stringify(report));
