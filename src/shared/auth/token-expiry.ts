const JWT_PARTS = 3;
const BASE64_BLOCK = 4;
const MS_PER_SECOND = 1000;

interface TokenPayload {
  exp?: unknown;
  iat?: unknown;
  sub?: unknown;
  tenantUuid?: unknown;
}

const decodeTokenPayload = (token: string | undefined): TokenPayload | null => {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== JWT_PARTS) return null;

  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(Math.ceil(base64.length / BASE64_BLOCK) * BASE64_BLOCK, '=');
    const payload: unknown = JSON.parse(atob(padded));
    if (typeof payload !== 'object' || payload === null) return null;
    return payload as TokenPayload;
  } catch {
    return null;
  }
};

const toMilliseconds = (seconds: unknown): number | null =>
  typeof seconds === 'number' && Number.isFinite(seconds) ? seconds * MS_PER_SECOND : null;

/** Vencimiento (`exp`) del JWT en milisegundos, o null si no se puede leer. No verifica la firma. */
export const decodeTokenExpiry = (token: string | undefined): number | null =>
  toMilliseconds(decodeTokenPayload(token)?.exp);

/**
 * Cuánto adelanta el reloj del servidor al del equipo: la hora de emisión (`iat`) del token recién
 * recibido menos la hora local. 0 si el token no trae `iat`.
 */
export const computeClockOffset = (token: string, now: number): number => {
  const issuedAt = toMilliseconds(decodeTokenPayload(token)?.iat);
  return issuedAt === null ? 0 : issuedAt - now;
};

/** Persona y clínica del token, para detectar que otra pestaña entró con otra cuenta. */
export const resolveTokenIdentity = (token: string | undefined): string | null => {
  const payload = decodeTokenPayload(token);
  if (!payload) return null;
  const { sub, tenantUuid } = payload;
  if (typeof sub !== 'string' && typeof tenantUuid !== 'string') return null;
  return `${typeof sub === 'string' ? sub : ''}|${typeof tenantUuid === 'string' ? tenantUuid : ''}`;
};

/** true solo si el token se lee y su `exp` ya pasó según `serverNow`. */
export const isTokenExpired = (token: string | undefined, serverNow: number): boolean => {
  const expiresAt = decodeTokenExpiry(token);
  return expiresAt !== null && expiresAt <= serverNow;
};

/** true solo si el token se lee y su `exp` todavía no pasa según `serverNow`. */
export const isTokenValid = (token: string | undefined, serverNow: number): boolean => {
  const expiresAt = decodeTokenExpiry(token);
  return expiresAt !== null && expiresAt > serverNow;
};
