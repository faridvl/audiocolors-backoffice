import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ExpiredRecovery,
  UnauthorizedAction,
  hasIdentityChanged,
  resolveExpiredRecovery,
  resolveUnauthorizedAction,
} from './session-recovery';

const toBase64Url = (value: object): string =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

const buildToken = (payload: object): string =>
  `${toBase64Url({ alg: 'HS256' })}.${toBase64Url(payload)}.firma`;

const NOW_MS = 1_800_000_000_000;
const NOW_S = NOW_MS / 1000;
const HOUR_S = 3600;
const KNOWN_IDENTITY = 'u1|t1';

describe('resolveUnauthorizedAction', () => {
  it('un 401 sin token expira la sesión sin intentar renovar', () => {
    assert.equal(
      resolveUnauthorizedAction({ hasToken: false, isRetry: false, isLoginAttempt: false }),
      UnauthorizedAction.EXPIRE,
    );
  });

  it('un 401 con token renueva y reintenta una vez', () => {
    assert.equal(
      resolveUnauthorizedAction({ hasToken: true, isRetry: false, isLoginAttempt: false }),
      UnauthorizedAction.REFRESH_AND_RETRY,
    );
  });

  it('un 401 en el reintento expira la sesión', () => {
    assert.equal(
      resolveUnauthorizedAction({ hasToken: true, isRetry: true, isLoginAttempt: false }),
      UnauthorizedAction.EXPIRE,
    );
  });

  it('un 401 del login no es sesión vencida', () => {
    assert.equal(
      resolveUnauthorizedAction({ hasToken: false, isRetry: false, isLoginAttempt: true }),
      UnauthorizedAction.PASS_THROUGH,
    );
  });
});

describe('resolveExpiredRecovery', () => {
  const sameUser = buildToken({ exp: NOW_S + HOUR_S, sub: 'u1', tenantUuid: 't1' });
  const otherUser = buildToken({ exp: NOW_S + HOUR_S, sub: 'u2', tenantUuid: 't1' });
  const otherTenant = buildToken({ exp: NOW_S + HOUR_S, sub: 'u1', tenantUuid: 't2' });
  const expired = buildToken({ exp: NOW_S - HOUR_S, sub: 'u1', tenantUuid: 't1' });

  it('otra pestaña volvió a entrar con la misma persona: retoma sin recargar', () => {
    assert.equal(
      resolveExpiredRecovery({
        cookieToken: sameUser,
        serverNow: NOW_MS,
        knownIdentity: KNOWN_IDENTITY,
      }),
      ExpiredRecovery.RESUME,
    );
  });

  it('otra pestaña entró como otra persona: recarga', () => {
    assert.equal(
      resolveExpiredRecovery({
        cookieToken: otherUser,
        serverNow: NOW_MS,
        knownIdentity: KNOWN_IDENTITY,
      }),
      ExpiredRecovery.RELOAD,
    );
  });

  it('otra pestaña entró en otro negocio: recarga', () => {
    assert.equal(
      resolveExpiredRecovery({
        cookieToken: otherTenant,
        serverNow: NOW_MS,
        knownIdentity: KNOWN_IDENTITY,
      }),
      ExpiredRecovery.RELOAD,
    );
  });

  it('sin cookie o con token vencido sigue expirada', () => {
    assert.equal(
      resolveExpiredRecovery({
        cookieToken: undefined,
        serverNow: NOW_MS,
        knownIdentity: KNOWN_IDENTITY,
      }),
      ExpiredRecovery.STAY_EXPIRED,
    );
    assert.equal(
      resolveExpiredRecovery({
        cookieToken: expired,
        serverNow: NOW_MS,
        knownIdentity: KNOWN_IDENTITY,
      }),
      ExpiredRecovery.STAY_EXPIRED,
    );
  });

  it('sin identidad conocida retoma', () => {
    assert.equal(
      resolveExpiredRecovery({ cookieToken: sameUser, serverNow: NOW_MS, knownIdentity: null }),
      ExpiredRecovery.RESUME,
    );
  });
});

describe('hasIdentityChanged', () => {
  it('un token sin sub o sin tenant no cuenta como cambio', () => {
    assert.equal(hasIdentityChanged(KNOWN_IDENTITY, buildToken({ exp: NOW_S })), false);
  });
});
