const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60 * MS_PER_SECOND;

/** Umbrales de la vigilancia de sesión: se ajustan aquí para probar sin esperar una hora. */
export const SESSION_RENEW_BEFORE_EXPIRY_MS = 5 * MS_PER_MINUTE;
export const SESSION_WARNING_BEFORE_EXPIRY_MS = 2 * MS_PER_MINUTE;
/** Una persona cuenta como activa si hizo algo dentro de esta ventana. */
export const SESSION_ACTIVITY_WINDOW_MS = 10 * MS_PER_MINUTE;
/** Revisión periódica: los timers de una pestaña oculta se congelan. */
export const SESSION_CHECK_INTERVAL_MS = 30 * MS_PER_SECOND;
export const SESSION_COUNTDOWN_TICK_MS = MS_PER_SECOND;
export const SESSION_ACTIVITY_THROTTLE_MS = MS_PER_SECOND;
export const SESSION_RENEW_RETRY_MS = 30 * MS_PER_SECOND;

export enum SessionAction {
  WAIT = 'WAIT',
  RENEW = 'RENEW',
  WARN = 'WARN',
  EXPIRE = 'EXPIRE',
}

interface DecideSessionActionInput {
  expiresAt: number;
  now: number;
  lastActivityAt: number;
  isWarningShown: boolean;
  /** Cuánto adelanta el reloj del servidor al local; `exp` está en hora del servidor. */
  clockOffsetMs?: number;
}

/**
 * Qué hacer con la sesión según lo que falta para el `exp` del token. Con el aviso abierto,
 * la actividad no lo cierra: solo "Seguir conectado" o un token renovado desde otra pestaña.
 */
export const decideSessionAction = ({
  expiresAt,
  now,
  lastActivityAt,
  isWarningShown,
  clockOffsetMs = 0,
}: DecideSessionActionInput): SessionAction => {
  const remaining = expiresAt - (now + clockOffsetMs);
  if (remaining <= 0) return SessionAction.EXPIRE;
  if (remaining > SESSION_RENEW_BEFORE_EXPIRY_MS) return SessionAction.WAIT;

  const isWarningDue = remaining <= SESSION_WARNING_BEFORE_EXPIRY_MS;
  if (isWarningShown && isWarningDue) return SessionAction.WARN;

  const isActive = now - lastActivityAt <= SESSION_ACTIVITY_WINDOW_MS;
  if (isActive) return SessionAction.RENEW;
  return isWarningDue ? SessionAction.WARN : SessionAction.WAIT;
};

/** Cuánto esperar para la próxima revisión: el siguiente umbral, sin pasar del intervalo. */
export const resolveNextCheckDelay = (
  expiresAt: number,
  now: number,
  clockOffsetMs = 0,
): number => {
  const remaining = expiresAt - (now + clockOffsetMs);
  const thresholds = [
    remaining - SESSION_RENEW_BEFORE_EXPIRY_MS,
    remaining - SESSION_WARNING_BEFORE_EXPIRY_MS,
    remaining,
  ].filter((delay) => delay > 0);
  return Math.min(SESSION_CHECK_INTERVAL_MS, ...thresholds);
};

/** Cuenta regresiva `m:ss`, redondeando hacia arriba el segundo en curso. */
export const formatCountdown = (remainingMs: number): string => {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / MS_PER_SECOND));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
};
