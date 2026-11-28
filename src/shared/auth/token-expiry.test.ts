import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { decodeTokenExpiry, resolveCookieExpiry } from './token-expiry';

const toBase64Url = (value: object): string =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

const buildToken = (payload: object): string =>
  `${toBase64Url({ alg: 'HS256' })}.${toBase64Url(payload)}.firma`;

describe('decodeTokenExpiry', () => {
  it('devuelve el exp en milisegundos', () => {
    assert.equal(decodeTokenExpiry(buildToken({ exp: 1_800_000_000 })), 1_800_000_000_000);
  });

  it('lee base64url con caracteres - y _', () => {
    const payload = { exp: 1_800_000_000, name: '???>>>~~~' };
    assert.equal(decodeTokenExpiry(buildToken(payload)), 1_800_000_000_000);
  });

  it('devuelve null si el token no sirve', () => {
    assert.equal(decodeTokenExpiry(undefined), null);
    assert.equal(decodeTokenExpiry(''), null);
    assert.equal(decodeTokenExpiry('no-es-jwt'), null);
    assert.equal(decodeTokenExpiry('a.%%%.c'), null);
    assert.equal(decodeTokenExpiry(buildToken({ sub: 'x' })), null);
    assert.equal(decodeTokenExpiry(buildToken({ exp: '1800000000' })), null);
  });
});

describe('resolveCookieExpiry', () => {
  const now = 1_700_000_000_000;

  it('usa la fecha del token si aún no pasó', () => {
    const expiry = resolveCookieExpiry(buildToken({ exp: now / 1000 + 3600 }), now);
    assert.equal(expiry?.getTime(), now + 3_600_000);
  });

  it('devuelve null si ya pasó o no se lee', () => {
    assert.equal(resolveCookieExpiry(buildToken({ exp: now / 1000 - 1 }), now), null);
    assert.equal(resolveCookieExpiry('basura', now), null);
  });
});
