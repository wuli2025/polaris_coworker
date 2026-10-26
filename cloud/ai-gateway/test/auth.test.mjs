import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verifyAssertion, keyId, AuthorityKeys, AuthError, AuthorityUnavailable } from '../src/auth.mjs';
import { token, rawKey } from './fixtures.mjs';
test('PA1 signing format, UTF-8 claims, fingerprint and defaults', () => {
  assert.equal(rawKey, '6kpsY-KcUgq-9VB7Ey7F-ZVHdq6-vnuSQh7qaRRG0iw');
  assert.equal(verifyAssertion(token(), rawKey).display_name, '测试');
  assert.equal(verifyAssertion(token({ display_name: undefined }), rawKey).display_name, '');
  assert.equal(verifyAssertion(`  ${token()}  `, rawKey).uid, 'uid-1');
});
test('rejects forgery, tampering, padding, unknown versions and invalid schemas', () => {
  const valid = token();
  for (const value of ['', 'bad', valid.replace('PA1', 'PA2'), valid + '.x', valid + '=', valid.replace('PA1.', 'PA1.e'), token({ uid: '  ' }), token({ email: undefined }), token({ iat: '100' }), token({ display_name: null })]) assert.throws(() => verifyAssertion(value, rawKey), AuthError);
  assert.throws(() => verifyAssertion(valid, Buffer.alloc(32, 1).toString('base64url')), AuthError);
});
test('exact Rust clock skew boundaries including expired and future assertions', () => {
  const now = 1700000000;
  assert.equal(verifyAssertion(token({ exp: now - 120 }, now), rawKey, now).uid, 'uid-1');
  assert.throws(() => verifyAssertion(token({ exp: now - 121 }, now), rawKey, now), AuthError);
  assert.equal(verifyAssertion(token({ iat: now + 120 }, now), rawKey, now).uid, 'uid-1');
  assert.throws(() => verifyAssertion(token({ iat: now + 121 }, now), rawKey, now), AuthError);
});
test('cache coalesces refreshes, tolerates bounded outage, rejects HTTP key substitution', async () => {
  let calls = 0, wrong = false;
  const keys = new AuthorityKeys({ url: 'http://authority.invalid', pinnedKey: rawKey, fetchFn: async () => {
    calls++; return Response.json({ alg: 'ed25519', publicKey: wrong ? Buffer.alloc(32, 1).toString('base64url') : rawKey, kid: keyId(rawKey) });
  } });
  await assert.rejects(keys.verify(token()), AuthorityUnavailable);
  await Promise.all([keys.refresh(), keys.refresh()]); assert.equal(calls, 1);
  assert.equal((await keys.verify(token())).uid, 'uid-1');
  wrong = true; await assert.rejects(keys.refresh(), AuthorityUnavailable);
  assert.equal((await keys.verify(token())).uid, 'uid-1');
  keys.lastSuccess = Date.now() - 86400001;
  await assert.rejects(keys.verify(token()), AuthorityUnavailable);
  await assert.rejects(keys.verify('bad'), AuthError);
});
