import { isTokenValid, resolveTokenIdentity } from './token-expiry';

export enum UnauthorizedAction {
  PASS_THROUGH = 'PASS_THROUGH',
  REFRESH_AND_RETRY = 'REFRESH_AND_RETRY',
  EXPIRE = 'EXPIRE',
}

interface UnauthorizedInput {
  hasToken: boolean;
  isRetry: boolean;
  isLoginAttempt: boolean;
}

/**
 * Qué hacer con un 401. Sin token la sesión ya terminó (la cookie venció o la borraron): no hay nada
 * que renovar. El 401 del login es una credencial mala y no es una sesión vencida.
 */
export const resolveUnauthorizedAction = ({
  hasToken,
  isRetry,
  isLoginAttempt,
}: UnauthorizedInput): UnauthorizedAction => {
  if (isLoginAttempt) return UnauthorizedAction.PASS_THROUGH;
  if (hasToken && !isRetry) return UnauthorizedAction.REFRESH_AND_RETRY;
  return UnauthorizedAction.EXPIRE;
};

/** Solo hay cambio cuando se conocen las dos identidades y difieren. */
export const hasIdentityChanged = (
  knownIdentity: string | null,
  token: string | undefined,
): boolean => {
  const currentIdentity = resolveTokenIdentity(token);
  return knownIdentity !== null && currentIdentity !== null && knownIdentity !== currentIdentity;
};

export enum ExpiredRecovery {
  STAY_EXPIRED = 'STAY_EXPIRED',
  RESUME = 'RESUME',
  RELOAD = 'RELOAD',
}

interface ExpiredRecoveryInput {
  cookieToken: string | undefined;
  serverNow: number;
  knownIdentity: string | null;
}

/**
 * Con la pantalla bloqueada, otra pestaña pudo volver a iniciar sesión: si la cookie trae un token
 * vigente, se retoma; si es de otra persona o negocio, se recarga para no mostrar datos ajenos.
 */
export const resolveExpiredRecovery = ({
  cookieToken,
  serverNow,
  knownIdentity,
}: ExpiredRecoveryInput): ExpiredRecovery => {
  if (!isTokenValid(cookieToken, serverNow)) return ExpiredRecovery.STAY_EXPIRED;
  return hasIdentityChanged(knownIdentity, cookieToken)
    ? ExpiredRecovery.RELOAD
    : ExpiredRecovery.RESUME;
};
