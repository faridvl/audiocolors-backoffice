import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  computeClockOffset,
  decodeTokenExpiry,
  isTokenExpired,
  isTokenValid,
  resolveTokenIdentity,
} from './token-expiry';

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

describe('computeClockOffset', () => {
  const now = 1_700_000_000_000;

  it('es positivo si el reloj del equipo está atrasado', () => {
    assert.equal(computeClockOffset(buildToken({ iat: now / 1000 + 4200 }), now), 4_200_000);
  });

  it('es negativo si el reloj del equipo está adelantado', () => {
    assert.equal(computeClockOffset(buildToken({ iat: now / 1000 - 4200 }), now), -4_200_000);
  });

  it('es 0 sin iat o con un token ilegible', () => {
    assert.equal(computeClockOffset(buildToken({ exp: 1 }), now), 0);
    assert.equal(computeClockOffset('basura', now), 0);
  });
});

describe('resolveTokenIdentity', () => {
  it('une sub y tenantUuid', () => {
    assert.equal(resolveTokenIdentity(buildToken({ sub: 'u1', tenantUuid: 't1' })), 'u1|t1');
  });

  it('distingue otra persona u otra clínica', () => {
    const base = resolveTokenIdentity(buildToken({ sub: 'u1', tenantUuid: 't1' }));
    assert.notEqual(resolveTokenIdentity(buildToken({ sub: 'u2', tenantUuid: 't1' })), base);
    assert.notEqual(resolveTokenIdentity(buildToken({ sub: 'u1', tenantUuid: 't2' })), base);
  });

  it('devuelve null sin ninguno de los dos o con token ilegible', () => {
    assert.equal(resolveTokenIdentity(buildToken({ exp: 1 })), null);
    assert.equal(resolveTokenIdentity(undefined), null);
  });
});

describe('isTokenExpired', () => {
  const now = 1_700_000_000_000;

  it('detecta un exp pasado', () => {
    assert.equal(isTokenExpired(buildToken({ exp: now / 1000 - 1 }), now), true);
    assert.equal(isTokenExpired(buildToken({ exp: now / 1000 + 60 }), now), false);
  });

  it('un token ilegible no cuenta como vencido', () => {
    assert.equal(isTokenExpired('basura', now), false);
    assert.equal(isTokenExpired(undefined, now), false);
  });
});

describe('isTokenValid', () => {
  const now = 1_700_000_000_000;

  it('es válido solo con un exp futuro legible', () => {
    assert.equal(isTokenValid(buildToken({ exp: now / 1000 + 60 }), now), true);
    assert.equal(isTokenValid(buildToken({ exp: now / 1000 - 1 }), now), false);
  });

  it('un token ilegible o ausente no es válido', () => {
    assert.equal(isTokenValid('basura', now), false);
    assert.equal(isTokenValid(undefined, now), false);
  });
});
