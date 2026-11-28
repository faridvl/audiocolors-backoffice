const JWT_PARTS = 3;
const BASE64_BLOCK = 4;
const MS_PER_SECOND = 1000;

interface TokenPayload {
  exp?: unknown;
}

/** Vencimiento (`exp`) del JWT en milisegundos, o null si no se puede leer. No verifica la firma. */
export const decodeTokenExpiry = (token: string | undefined): number | null => {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== JWT_PARTS) return null;

  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(Math.ceil(base64.length / BASE64_BLOCK) * BASE64_BLOCK, '=');
    const payload: unknown = JSON.parse(atob(padded));
    if (typeof payload !== 'object' || payload === null) return null;
    const { exp } = payload as TokenPayload;
    return typeof exp === 'number' && Number.isFinite(exp) ? exp * MS_PER_SECOND : null;
  } catch {
    return null;
  }
};

/** Fecha de vencimiento de las cookies: la del token, si aún no pasó. */
export const resolveCookieExpiry = (token: string, now: number): Date | null => {
  const expiresAt = decodeTokenExpiry(token);
  return expiresAt !== null && expiresAt > now ? new Date(expiresAt) : null;
};
