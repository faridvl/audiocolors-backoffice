import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { useQueryClient } from '@tanstack/react-query';
import { RefreshResult, refreshAccessToken } from '@/shared/api/api-service-client';
import { decodeTokenExpiry, resolveTokenIdentity } from '@/shared/auth/token-expiry';
import {
  SESSION_ACTIVITY_THROTTLE_MS,
  SESSION_CHECK_INTERVAL_MS,
  SESSION_COUNTDOWN_TICK_MS,
  SESSION_RENEW_RETRY_MS,
  SessionAction,
  decideSessionAction,
  resolveNextCheckDelay,
} from '@/shared/auth/session-timing';
import { readClockOffset } from '@/shared/auth/session-clock';
import {
  ExpiredRecovery,
  hasIdentityChanged,
  resolveExpiredRecovery,
} from '@/shared/auth/session-recovery';
import {
  SESSION_EXPIRED_EVENT,
  isSessionClosing,
  markSessionClosing,
  registerSessionWatcher,
  resetSessionClosing,
} from '@/shared/auth/session-events';
import { routesPublic } from '@/shared/navigation/routes';
import { CookiesManager } from '@/shared/utils/cookies-manager';
import { useLogout } from '@/hooks/use-logout';

export enum SessionPhase {
  ACTIVE = 'ACTIVE',
  WARNING = 'WARNING',
  EXPIRED = 'EXPIRED',
}

interface SessionState {
  phase: SessionPhase;
  remainingMs: number;
}

const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'wheel', 'scroll'] as const;
const ACTIVITY_LISTENER_OPTIONS = { capture: true, passive: true } as const;

// Vive fuera del hook para que la actividad no se pierda al cambiar de página (AppLayout se remonta).
let lastActivityAt = Date.now();

/**
 * Vigila el `exp` del token de la cookie: lo renueva en silencio si la persona está activa, avisa
 * antes de que venza y bloquea la pantalla cuando venció, sin recargar ni perder lo que escribió.
 */
export function useSessionExpiry() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const logout = useLogout();
  const [state, setState] = useState<SessionState>({ phase: SessionPhase.ACTIVE, remainingMs: 0 });
  const [isKeepingAlive, setIsKeepingAlive] = useState(false);
  const [hasKeepAliveError, setHasKeepAliveError] = useState(false);
  const phaseRef = useRef(SessionPhase.ACTIVE);
  const lastRenewAttemptRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout>>();
  const evaluateRef = useRef<() => void>(() => undefined);
  const isMountedRef = useRef(true);
  // Las páginas privadas llegan con cookie (lo exige el SSR): si luego desaparece, la sesión terminó.
  const hadTokenRef = useRef(false);
  const knownIdentityRef = useRef<string | null>(null);
  // Un token que el API rechazó sigue "vigente" por reloj: no debe retomar la sesión.
  const expiredTokenRef = useRef<string | undefined>(undefined);

  const updateState = useCallback((next: SessionState) => {
    phaseRef.current = next.phase;
    setState(next);
  }, []);

  const expire = useCallback(() => {
    clearTimeout(timerRef.current);
    expiredTokenRef.current = CookiesManager.getAccessToken();
    setHasKeepAliveError(false);
    updateState({ phase: SessionPhase.EXPIRED, remainingMs: 0 });
    timerRef.current = setTimeout(() => evaluateRef.current(), SESSION_CHECK_INTERVAL_MS);
  }, [updateState]);

  const scheduleNext = useCallback(() => {
    clearTimeout(timerRef.current);

    const token = CookiesManager.getAccessToken();
    const expiresAt = token ? decodeTokenExpiry(token) : null;
    let delay = SESSION_CHECK_INTERVAL_MS;
    if (phaseRef.current === SessionPhase.WARNING) {
      delay = SESSION_COUNTDOWN_TICK_MS;
    } else if (phaseRef.current === SessionPhase.ACTIVE && expiresAt !== null) {
      delay = resolveNextCheckDelay(expiresAt, Date.now(), readClockOffset());
    }
    timerRef.current = setTimeout(() => evaluateRef.current(), delay);
  }, []);

  const evaluate = useCallback(() => {
    if (isSessionClosing()) return;
    const token = CookiesManager.getAccessToken();

    if (phaseRef.current === SessionPhase.EXPIRED) {
      // Otra pestaña pudo volver a iniciar sesión: la cookie manda.
      const cookieToken = token === expiredTokenRef.current ? undefined : token;
      const recovery = resolveExpiredRecovery({
        cookieToken,
        serverNow: Date.now() + readClockOffset(),
        knownIdentity: knownIdentityRef.current,
      });
      if (recovery === ExpiredRecovery.RELOAD) {
        window.location.reload();
        return;
      }
      if (recovery === ExpiredRecovery.RESUME) {
        expiredTokenRef.current = undefined;
        hadTokenRef.current = true;
        updateState({ phase: SessionPhase.ACTIVE, remainingMs: 0 });
      }
      scheduleNext();
      return;
    }

    if (hasIdentityChanged(knownIdentityRef.current, token)) {
      window.location.reload();
      return;
    }
    knownIdentityRef.current ??= resolveTokenIdentity(token);

    if (token) {
      hadTokenRef.current = true;
    } else if (hadTokenRef.current) {
      expire();
      return;
    }

    const expiresAt = token ? decodeTokenExpiry(token) : null;
    // Un token ilegible no se puede vigilar: el 401 del API avisa si hace falta.
    if (expiresAt === null) {
      if (phaseRef.current === SessionPhase.WARNING) {
        updateState({ phase: SessionPhase.ACTIVE, remainingMs: 0 });
      }
      scheduleNext();
      return;
    }

    const now = Date.now();
    const clockOffsetMs = readClockOffset();
    const action = decideSessionAction({
      expiresAt,
      now,
      lastActivityAt,
      isWarningShown: phaseRef.current === SessionPhase.WARNING,
      clockOffsetMs,
    });

    if (action === SessionAction.EXPIRE) {
      expire();
      return;
    }
    if (action === SessionAction.WARN) {
      updateState({
        phase: SessionPhase.WARNING,
        remainingMs: expiresAt - (now + clockOffsetMs),
      });
    } else {
      if (phaseRef.current === SessionPhase.WARNING) {
        // Otra pestaña renovó el token: el aviso ya no aplica.
        setHasKeepAliveError(false);
        updateState({ phase: SessionPhase.ACTIVE, remainingMs: 0 });
      }
      const canRetryRenew = now - lastRenewAttemptRef.current >= SESSION_RENEW_RETRY_MS;
      if (action === SessionAction.RENEW && canRetryRenew) {
        lastRenewAttemptRef.current = now;
        void refreshAccessToken().then((result) => {
          if (!isMountedRef.current) return;
          // Sin red no se sabe si la sesión sigue viva: se reintenta a los 30 s.
          if (result === RefreshResult.REJECTED) expire();
          else evaluateRef.current();
        });
      }
    }
    scheduleNext();
  }, [expire, scheduleNext, updateState]);

  evaluateRef.current = evaluate;

  useEffect(() => {
    isMountedRef.current = true;
    const unregister = registerSessionWatcher();
    const initialToken = CookiesManager.getAccessToken();
    hadTokenRef.current = Boolean(initialToken);
    knownIdentityRef.current = resolveTokenIdentity(initialToken);
    let lastRecordedAt = 0;

    const recordActivity = () => {
      const now = Date.now();
      if (now - lastRecordedAt < SESSION_ACTIVITY_THROTTLE_MS) return;
      lastRecordedAt = now;
      lastActivityAt = now;
    };
    const handleRecheck = () => {
      if (document.visibilityState === 'visible') evaluateRef.current();
    };
    const handleExpiredEvent = () => {
      if (isSessionClosing()) return;
      expire();
    };

    ACTIVITY_EVENTS.forEach((name) =>
      window.addEventListener(name, recordActivity, ACTIVITY_LISTENER_OPTIONS),
    );
    document.addEventListener('visibilitychange', handleRecheck);
    window.addEventListener('focus', handleRecheck);
    window.addEventListener(SESSION_EXPIRED_EVENT, handleExpiredEvent);
    evaluateRef.current();

    return () => {
      isMountedRef.current = false;
      unregister();
      clearTimeout(timerRef.current);
      ACTIVITY_EVENTS.forEach((name) =>
        window.removeEventListener(name, recordActivity, ACTIVITY_LISTENER_OPTIONS),
      );
      document.removeEventListener('visibilitychange', handleRecheck);
      window.removeEventListener('focus', handleRecheck);
      window.removeEventListener(SESSION_EXPIRED_EVENT, handleExpiredEvent);
    };
  }, [expire]);

  const handleKeepAlive = async () => {
    setHasKeepAliveError(false);
    setIsKeepingAlive(true);
    const result = await refreshAccessToken();
    if (!isMountedRef.current) return;
    setIsKeepingAlive(false);
    if (result === RefreshResult.REJECTED) {
      expire();
      return;
    }
    if (result === RefreshResult.UNREACHABLE) {
      // El aviso sigue abierto: la persona puede reintentar cuando vuelva la conexión.
      setHasKeepAliveError(true);
      return;
    }
    updateState({ phase: SessionPhase.ACTIVE, remainingMs: 0 });
    scheduleNext();
  };

  const handleGoToLogin = () => {
    // Otra pestaña pudo volver a entrar mientras el aviso estaba abierto: no se borra una sesión viva.
    const token = CookiesManager.getAccessToken();
    const recovery = resolveExpiredRecovery({
      cookieToken: token === expiredTokenRef.current ? undefined : token,
      serverNow: Date.now() + readClockOffset(),
      knownIdentity: knownIdentityRef.current,
    });
    if (recovery === ExpiredRecovery.RELOAD) {
      window.location.reload();
      return;
    }
    if (recovery === ExpiredRecovery.RESUME) {
      expiredTokenRef.current = undefined;
      updateState({ phase: SessionPhase.ACTIVE, remainingMs: 0 });
      scheduleNext();
      return;
    }

    // La guarda de cambios sin guardar no puede cancelar esta salida: la sesión ya no existe.
    markSessionClosing();
    CookiesManager.clearAll();
    const redirect = encodeURIComponent(router.asPath);
    void router
      .replace(`${routesPublic.login}?expired=true&redirect=${redirect}`)
      .then((isNavigated) => {
        // La caché solo se vacía si la navegación ocurrió: si falla, la pantalla sigue en uso.
        if (isNavigated) queryClient.clear();
        else resetSessionClosing();
      })
      .catch(() => resetSessionClosing());
  };

  return {
    phase: state.phase,
    remainingMs: state.remainingMs,
    isKeepingAlive,
    hasKeepAliveError,
    handleKeepAlive,
    handleLogout: logout,
    handleGoToLogin,
  };
}
