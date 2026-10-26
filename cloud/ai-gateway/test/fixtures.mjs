import { createPrivateKey, createPublicKey, sign } from 'node:crypto';
import { keyId } from '../src/auth.mjs';
// Deterministic test-only seed, unrelated to the real authority's signing key.
export const privateKey = createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.alloc(32, 7)]), type: 'pkcs8', format: 'der' });
export const rawKey = createPublicKey(privateKey).export({ type: 'spki', format: 'der' }).subarray(-32).toString('base64url');
export function token(patch = {}, now = Math.floor(Date.now() / 1000)) {
  const claims = { iss: keyId(rawKey), uid: 'uid-1', username: 'test', email: 'test@example.com', display_name: '测试', iat: now, exp: now + 300, ...patch };
  const head = `PA1.${Buffer.from(JSON.stringify(claims)).toString('base64url')}`;
  return `${head}.${sign(null, Buffer.from(head, 'ascii'), privateKey).toString('base64url')}`;
}
