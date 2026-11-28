import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  SESSION_ACTIVITY_WINDOW_MS,
  SESSION_CHECK_INTERVAL_MS,
  SESSION_RENEW_BEFORE_EXPIRY_MS,
  SESSION_WARNING_BEFORE_EXPIRY_MS,
  SessionAction,
  decideSessionAction,
  formatCountdown,
  resolveNextCheckDelay,
} from './session-timing';

const MINUTE = 60_000;
const NOW = 1_000_000_000;

const decide = (remainingMs: number, idleMs: number, isWarningShown = false) =>
  decideSessionAction({
    expiresAt: NOW + remainingMs,
    now: NOW,
    lastActivityAt: NOW - idleMs,
    isWarningShown,
  });

describe('decideSessionAction', () => {
  it('espera mientras falta más del umbral de renovación', () => {
    assert.equal(decide(SESSION_RENEW_BEFORE_EXPIRY_MS + 1, 0), SessionAction.WAIT);
  });

  it('renueva a los 5 minutos si hubo actividad', () => {
    assert.equal(decide(5 * MINUTE, MINUTE), SessionAction.RENEW);
    assert.equal(decide(3 * MINUTE, MINUTE), SessionAction.RENEW);
  });

  it('sin actividad espera hasta los 2 minutos y entonces avisa', () => {
    const idle = SESSION_ACTIVITY_WINDOW_MS + 1;
    assert.equal(decide(4 * MINUTE, idle), SessionAction.WAIT);
    assert.equal(decide(SESSION_WARNING_BEFORE_EXPIRY_MS, idle), SessionAction.WARN);
  });

  it('con el aviso abierto sigue avisando aunque haya actividad', () => {
    assert.equal(decide(MINUTE, 0, true), SessionAction.WARN);
  });

  it('con el aviso abierto y token renovado, deja de avisar', () => {
    assert.equal(decide(55 * MINUTE, 0, true), SessionAction.WAIT);
  });

  it('expira cuando no queda tiempo', () => {
    assert.equal(decide(0, 0), SessionAction.EXPIRE);
    assert.equal(decide(-MINUTE, 0, true), SessionAction.EXPIRE);
  });
});

describe('decideSessionAction con desfase de reloj', () => {
  const SKEW = 70 * MINUTE;
  const TOKEN_LIFETIME = 60 * MINUTE;
  // Token recién emitido: el servidor lo emite en su hora y vence 60 minutos después.
  const decideWithSkew = (clockOffsetMs: number) =>
    decideSessionAction({
      expiresAt: NOW + clockOffsetMs + TOKEN_LIFETIME,
      now: NOW,
      lastActivityAt: NOW,
      isWarningShown: false,
      clockOffsetMs,
    });

  it('un reloj local adelantado 70 minutos no expira la sesión en el acto', () => {
    assert.equal(decideWithSkew(-SKEW), SessionAction.WAIT);
  });

  it('un reloj local atrasado 70 minutos no deja la sesión sin avisar', () => {
    const expiresAt = NOW + SKEW + 4 * MINUTE;
    const action = decideSessionAction({
      expiresAt,
      now: NOW,
      lastActivityAt: NOW,
      isWarningShown: false,
      clockOffsetMs: SKEW,
    });
    assert.equal(action, SessionAction.RENEW);
    assert.equal(
      decideSessionAction({
        expiresAt: NOW + SKEW + MINUTE,
        now: NOW,
        lastActivityAt: NOW - SESSION_ACTIVITY_WINDOW_MS - 1,
        isWarningShown: false,
        clockOffsetMs: SKEW,
      }),
      SessionAction.WARN,
    );
  });

  it('sin desfase se comporta como antes', () => {
    assert.equal(decideWithSkew(0), SessionAction.WAIT);
  });

  it('el próximo chequeo también usa la hora del servidor', () => {
    const expiresAt = NOW - SKEW + SESSION_RENEW_BEFORE_EXPIRY_MS + 10_000;
    assert.equal(resolveNextCheckDelay(expiresAt, NOW, -SKEW), 10_000);
  });
});

describe('resolveNextCheckDelay', () => {
  it('revisa en el siguiente umbral si está cerca', () => {
    const expiresAt = NOW + SESSION_RENEW_BEFORE_EXPIRY_MS + 10_000;
    assert.equal(resolveNextCheckDelay(expiresAt, NOW), 10_000);
  });

  it('no pasa del intervalo de revisión', () => {
    assert.equal(resolveNextCheckDelay(NOW + 60 * MINUTE, NOW), SESSION_CHECK_INTERVAL_MS);
  });

  it('con poco tiempo apunta al vencimiento', () => {
    assert.equal(resolveNextCheckDelay(NOW + 1_500, NOW), 1_500);
  });
});

describe('formatCountdown', () => {
  it('formatea m:ss redondeando el segundo en curso hacia arriba', () => {
    assert.equal(formatCountdown(2 * MINUTE), '2:00');
    assert.equal(formatCountdown(65_001), '1:06');
    assert.equal(formatCountdown(9_000), '0:09');
    assert.equal(formatCountdown(-5), '0:00');
  });
});
