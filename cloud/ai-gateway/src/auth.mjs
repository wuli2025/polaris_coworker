import { createHash, createPublicKey, verify } from 'node:crypto';

const SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');
export class AuthError extends Error {}
export class AuthorityUnavailable extends Error {}

export function decodeBase64url(text, length) {
  if (typeof text !== 'string' || !/^[A-Za-z0-9_-]+$/.test(text)) throw new AuthError('Invalid base64url');
  const bytes = Buffer.from(text, 'base64url');
  if (bytes.toString('base64url') !== text || (length && bytes.length !== length)) throw new AuthError('Invalid base64url');
  return bytes;
}
export function publicKey(raw) {
  return createPublicKey({ key: Buffer.concat([SPKI_PREFIX, decodeBase64url(raw, 32)]), type: 'spki', format: 'der' });
}
export function keyId(raw) {
  return createHash('sha256').update(decodeBase64url(raw, 32)).digest('hex').slice(0, 16);
}

// authority.rs: sign the ASCII PA1.<payload>, not decoded JSON. No JWT headers.
export function verifyAssertion(assertion, rawKey, now = Math.floor(Date.now() / 1000)) {
  try {
    if (typeof assertion !== 'string' || assertion.length > 16384) throw new AuthError();
    const [version, payload, signature, extra] = assertion.trim().split('.');
    if (version !== 'PA1' || extra !== undefined) throw new AuthError();
    if (!verify(null, Buffer.from(`PA1.${payload}`, 'ascii'), publicKey(rawKey), decodeBase64url(signature, 64))) throw new AuthError();
    const claims = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(decodeBase64url(payload)));
    for (const k of ['iss', 'uid', 'username', 'email']) if (typeof claims?.[k] !== 'string') throw new AuthError();
    if (claims.display_name === undefined) claims.display_name = '';
    if (typeof claims.display_name !== 'string' || !Number.isSafeInteger(claims.iat) || !Number.isSafeInteger(claims.exp)) throw new AuthError();
    // Same inclusive boundary and 120s skew as verify_assertion_with in Rust.
    if (claims.exp + 120 < now || claims.iat - 120 > now || !claims.uid.trim()) throw new AuthError();
    return claims;
  } catch { throw new AuthError('Invalid or expired Polaris assertion'); }
}

export class AuthorityKeys {
  constructor({ url, pinnedKey, refreshMs = 300000, maxStaleMs = 86400000, fetchFn = fetch, log = () => {} }) {
    if (!pinnedKey) throw new Error('AUTHORITY_PUBLIC_KEY is required; verify and pin the account key first');
    publicKey(pinnedKey);
    Object.assign(this, { url, pinnedKey, refreshMs, maxStaleMs, fetchFn, log });
    this.lastSuccess = 0;
  }
  async refresh() {
    if (this.pending) return this.pending;
    this.pending = (async () => {
      const r = await this.fetchFn(this.url, { signal: AbortSignal.timeout(10000), redirect: 'error' });
      if (!r.ok) throw new AuthorityUnavailable();
      const body = await r.text();
      if (body.length > 4096) throw new AuthorityUnavailable();
      const data = JSON.parse(body);
      publicKey(data.publicKey);
      if (data.alg !== 'ed25519' || data.publicKey !== this.pinnedKey || data.kid !== keyId(data.publicKey)) throw new AuthorityUnavailable();
      this.lastSuccess = Date.now();
    })();
    try { await this.pending; } finally { this.pending = null; }
  }
  ready() { return this.lastSuccess > 0 && Date.now() - this.lastSuccess <= this.maxStaleMs; }
  async start() {
    await this.refresh().catch(() => this.log({ event: 'authority_refresh_failed' }));
    this.timer = setInterval(() => this.refresh().catch(() => this.log({ event: 'authority_refresh_failed' })), this.refreshMs);
    this.timer.unref();
  }
  stop() { clearInterval(this.timer); }
  async verify(token) {
    // Malformed/forged tokens remain 401 even during an authority outage.
    const claims = verifyAssertion(token, this.pinnedKey);
    if (!this.ready()) throw new AuthorityUnavailable('Account authority unavailable');
    return claims;
  }
}
