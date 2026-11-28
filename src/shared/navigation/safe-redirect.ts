import { routesPublic } from './routes';

const BACKSLASH = String.fromCharCode(92);
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

/** Ruta interna a la que volver tras el login; null si el valor podría llevar fuera del sitio. */
export const resolveSafeRedirect = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  if (!value.startsWith('/') || value.startsWith('//')) return null;
  if (value.includes('://') || value.includes(BACKSLASH) || CONTROL_CHARACTERS.test(value)) {
    return null;
  }
  const pathname = value.split(/[?#]/)[0];
  if (pathname === routesPublic.login || pathname.startsWith(`${routesPublic.login}/`)) return null;
  return value;
};
