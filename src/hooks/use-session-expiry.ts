import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { useQueryClient } from '@tanstack/react-query';
import { refreshAccessToken } from '@/shared/api/api-service-client';
import { decodeTokenExpiry } from '@/shared/auth/token-expiry';
import {
  SESSION_ACTIVITY_THROTTLE_MS,
  SESSION_CHECK_INTERVAL_MS,
  SESSION_COUNTDOWN_TICK_MS,
  SESSION_RENEW_RETRY_MS,
  SessionAction,
  decideSessionAction,
  resolveNextCheckDelay,
} from '@/shared/auth/session-timing';
import { SESSION_EXPIRED_EVENT, registerSessionWatcher } from '@/shared/auth/session-events';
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

const ACTIVITY_EVENTS = ['pointerdown', 'keydown'] as const;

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
  const phaseRef = useRef(SessionPhase.ACTIVE);
  const lastRenewAttemptRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout>>();
  const evaluateRef = useRef<() => void>(() => undefined);

  const updateState = useCallback((next: SessionState) => {
    phaseRef.current = next.phase;
    setState(next);
  }, []);

  const scheduleNext = useCallback(() => {
    clearTimeout(timerRef.current);
    if (phaseRef.current === SessionPhase.EXPIRED) return;

    const token = CookiesManager.getAccessToken();
    const expiresAt = token ? decodeTokenExpiry(token) : null;
    let delay = SESSION_CHECK_INTERVAL_MS;
    if (phaseRef.current === SessionPhase.WARNING) {
      delay = SESSION_COUNTDOWN_TICK_MS;
    } else if (expiresAt !== null) {
      delay = resolveNextCheckDelay(expiresAt, Date.now());
    }
    timerRef.current = setTimeout(() => evaluateRef.current(), delay);
  }, []);

  const evaluate = useCallback(() => {
    if (phaseRef.current === SessionPhase.EXPIRED) return;

    const token = CookiesManager.getAccessToken();
    const expiresAt = token ? decodeTokenExpiry(token) : null;
    // Sin token legible no hay nada que vigilar: el 401 del API avisa si hace falta.
    if (expiresAt === null) {
      if (phaseRef.current === SessionPhase.WARNING) {
        updateState({ phase: SessionPhase.ACTIVE, remainingMs: 0 });
      }
      scheduleNext();
      return;
    }

    const now = Date.now();
    const action = decideSessionAction({
      expiresAt,
      now,
      lastActivityAt,
      isWarningShown: phaseRef.current === SessionPhase.WARNING,
    });

    if (action === SessionAction.EXPIRE) {
      clearTimeout(timerRef.current);
      updateState({ phase: SessionPhase.EXPIRED, remainingMs: 0 });
      return;
    }
    if (action === SessionAction.WARN) {
      updateState({ phase: SessionPhase.WARNING, remainingMs: expiresAt - now });
    } else {
      if (phaseRef.current === SessionPhase.WARNING) {
        // Otra pestaña renovó el token: el aviso ya no aplica.
        updateState({ phase: SessionPhase.ACTIVE, remainingMs: 0 });
      }
      const canRetryRenew = now - lastRenewAttemptRef.current >= SESSION_RENEW_RETRY_MS;
      if (action === SessionAction.RENEW && canRetryRenew) {
        lastRenewAttemptRef.current = now;
        void refreshAccessToken().then(() => evaluateRef.current());
      }
    }
    scheduleNext();
  }, [scheduleNext, updateState]);

  evaluateRef.current = evaluate;

  useEffect(() => {
    const unregister = registerSessionWatcher();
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
      clearTimeout(timerRef.current);
      updateState({ phase: SessionPhase.EXPIRED, remainingMs: 0 });
    };

    ACTIVITY_EVENTS.forEach((name) => window.addEventListener(name, recordActivity, true));
    document.addEventListener('visibilitychange', handleRecheck);
    window.addEventListener('focus', handleRecheck);
    window.addEventListener(SESSION_EXPIRED_EVENT, handleExpiredEvent);
    evaluateRef.current();

    return () => {
      unregister();
      clearTimeout(timerRef.current);
      ACTIVITY_EVENTS.forEach((name) => window.removeEventListener(name, recordActivity, true));
      document.removeEventListener('visibilitychange', handleRecheck);
      window.removeEventListener('focus', handleRecheck);
      window.removeEventListener(SESSION_EXPIRED_EVENT, handleExpiredEvent);
    };
  }, [updateState]);

  const handleKeepAlive = async () => {
    setIsKeepingAlive(true);
    const isRenewed = await refreshAccessToken();
    setIsKeepingAlive(false);
    if (!isRenewed) {
      clearTimeout(timerRef.current);
      updateState({ phase: SessionPhase.EXPIRED, remainingMs: 0 });
      return;
    }
    updateState({ phase: SessionPhase.ACTIVE, remainingMs: 0 });
    scheduleNext();
  };

  const handleGoToLogin = () => {
    const redirect = encodeURIComponent(router.asPath);
    CookiesManager.clearAll();
    queryClient.clear();
    void router.replace(`${routesPublic.login}?expired=true&redirect=${redirect}`);
  };

  return {
    phase: state.phase,
    remainingMs: state.remainingMs,
    isKeepingAlive,
    handleKeepAlive,
    handleLogout: logout,
    handleGoToLogin,
  };
}
