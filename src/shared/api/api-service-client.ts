import { env } from '@/shared/api/config';
import { CookiesManager } from '@/shared/utils/cookies-manager';
import { LoginResponse } from '@/types/auth/auth';
import { routesPublic } from '@/shared/navigation/routes';
import { UnauthorizedAction, resolveUnauthorizedAction } from '@/shared/auth/session-recovery';
import { markSessionClosing, notifySessionExpired } from '@/shared/auth/session-events';

// En local, un origen que el API no tiene en ALLOWED_ORIGINS (CORS) falla igual
// que una red caída: el navegador no deja distinguirlos.
const NETWORK_ERROR_MESSAGE =
  process.env.NODE_ENV === 'development'
    ? 'No se pudo conectar con el API. En local, la app tiene que correr en http://localhost:3000: el API rechaza otros puertos.'
    : 'No hay conexión. Revisa tu internet e inténtalo de nuevo.';
const SESSION_EXPIRED_MESSAGE = 'Tu sesión expiró. Inicia sesión de nuevo.';
const GENERIC_ERROR_MESSAGE = 'Ocurrió un error inesperado. Intenta de nuevo.';

export enum HttpStatus {
  BAD_REQUEST = 400,
  UNAUTHORIZED = 401,
  FORBIDDEN = 403,
  NOT_FOUND = 404,
  CONFLICT = 409,
}

/** Error del API con su status, para distinguir p. ej. un 403 de rol de una falla real. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** Errores 400 por campo, cuando el API los detalla. */
    readonly details: ApiFieldError[] = [],
    /** Código estable del error (p. ej. EQUIPMENT_REQUIRED), cuando el API lo manda. */
    readonly code?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** La API no se pudo alcanzar (red caída o CORS): no es una sesión vencida. */
export class NetworkError extends Error {
  constructor() {
    super(NETWORK_ERROR_MESSAGE);
    this.name = 'NetworkError';
  }
}

/** El token ya no sirve y no se pudo renovar; el aviso de sesión expirada ya se atendió. */
export class SessionExpiredError extends Error {
  constructor() {
    super(SESSION_EXPIRED_MESSAGE);
    this.name = 'SessionExpiredError';
  }
}

export interface ApiFieldError {
  field: string;
  message: string;
}

interface ApiErrorBody {
  message?: string | string[];
  details?: ApiFieldError[];
  code?: string;
  error?: { message?: string | string[]; code?: string };
}

const resolveFieldErrors = (body: ApiErrorBody | null): ApiFieldError[] =>
  Array.isArray(body?.details) ? body.details : [];

/** Aviso para que la sesión (`/auth/me`) se relea cuando el acceso del usuario cambió. */
export const ACCESS_REFRESHED_EVENT = 'access-refreshed';
const REFRESH_ENDPOINT = '/auth/refresh';

const LOGIN_ENDPOINT = '/auth/login';

export enum RefreshResult {
  RENEWED = 'RENEWED',
  /** Sin token o el API rechazó el refresh (401/403): la sesión terminó. */
  REJECTED = 'REJECTED',
  /** Red caída o API caído: no se sabe si la sesión sigue viva, se reintenta. */
  UNREACHABLE = 'UNREACHABLE',
}

/**
 * Un 401 o un 403 puede ser un acceso cambiado después de iniciar sesión (el token lleva el
 * acceso viejo). Se pide un token nuevo y se distingue "la sesión terminó" de "no hay red".
 */
const requestTokenRefresh = async (): Promise<RefreshResult> => {
  const token = CookiesManager.getAccessToken();
  if (!token) return RefreshResult.REJECTED;
  try {
    const response = await fetch(`${env.API.IDENTITY_URL}${REFRESH_ENDPOINT}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
    });
    if (response.status === HttpStatus.UNAUTHORIZED || response.status === HttpStatus.FORBIDDEN) {
      return RefreshResult.REJECTED;
    }
    if (!response.ok) return RefreshResult.UNREACHABLE;
    const refreshed = await parseJsonBody<LoginResponse>(response);
    if (!refreshed?.access_token) return RefreshResult.UNREACHABLE;
    CookiesManager.setSession(
      refreshed.access_token,
      refreshed.user?.name ?? CookiesManager.getUserName() ?? '',
    );
    window.dispatchEvent(new Event(ACCESS_REFRESHED_EVENT));
    return RefreshResult.RENEWED;
  } catch {
    return RefreshResult.UNREACHABLE;
  }
};

let refreshInFlight: Promise<RefreshResult> | null = null;

/** Varias llamadas a la vez (401, renovación por actividad) comparten un solo refresh. */
export const refreshAccessToken = (): Promise<RefreshResult> => {
  if (!refreshInFlight) {
    refreshInFlight = requestTokenRefresh().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
};

export const handleSessionExpired = (): void => {
  markSessionClosing();
  CookiesManager.clearAll();
  if (typeof window !== 'undefined') {
    window.location.href = `${routesPublic.login}?expired=true`;
  }
};

/**
 * El API devuelve `message` como string o como string[] (errores de validacion
 * de Zod/class-validator). Se normaliza a una sola linea legible.
 */
const resolveErrorMessage = (body: ApiErrorBody | null, fallback: string): string => {
  const message = body?.message ?? body?.error?.message;
  if (!message) return fallback;
  return Array.isArray(message) ? message.join('. ') : message;
};

/**
 * Lee el body como JSON tolerando respuestas vacias: algunos endpoints
 * responden 200/201 sin cuerpo y `response.json()` lanzaria SyntaxError.
 */
const parseJsonBody = async <T>(response: Response): Promise<T | null> => {
  const rawBody = await response.text();
  if (!rawBody) return null;

  try {
    return JSON.parse(rawBody) as T;
  } catch {
    return null;
  }
};

/**
 * `fetch` con la sesión: pone el token, comparte el refresh, reintenta una vez y avisa al modal de
 * sesión expirada. Lo usan el fetcher JSON y las subidas multipart (que fijan su propio Content-Type).
 */
export async function fetchWithSession(
  url: string,
  options: RequestInit = {},
  isRetry = false,
): Promise<Response> {
  const token = CookiesManager.getAccessToken();
  const headers = new Headers(options.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(url, { ...options, headers });
  } catch {
    throw new NetworkError();
  }

  if (response.status === HttpStatus.UNAUTHORIZED) {
    const action = resolveUnauthorizedAction({
      hasToken: Boolean(token),
      isRetry,
      isLoginAttempt: url.endsWith(LOGIN_ENDPOINT),
    });
    if (action === UnauthorizedAction.REFRESH_AND_RETRY) {
      // Un token viejo (sin `attendsPatients` o con un rol legado) se arregla con un refresh.
      const result = await refreshAccessToken();
      if (result === RefreshResult.RENEWED) return fetchWithSession(url, options, true);
      if (result === RefreshResult.UNREACHABLE) throw new NetworkError();
    }
    if (action !== UnauthorizedAction.PASS_THROUGH) {
      // Con la app abierta, el aviso de sesión expirada conserva lo que la persona escribió.
      if (!notifySessionExpired()) handleSessionExpired();
      throw new SessionExpiredError();
    }
  }

  const isAccessDenied = response.status === HttpStatus.FORBIDDEN;
  if (
    isAccessDenied &&
    token &&
    !isRetry &&
    (await refreshAccessToken()) === RefreshResult.RENEWED
  ) {
    return fetchWithSession(url, options, true);
  }

  return response;
}

async function fetcher<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers({
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  });

  const response = await fetchWithSession(url, { ...options, headers });

  if (response.status === HttpStatus.UNAUTHORIZED) {
    const errorBody = await parseJsonBody<ApiErrorBody>(response);
    throw new Error(resolveErrorMessage(errorBody, 'Credenciales inválidas'));
  }

  if (response.status === 204) return null as T;

  const data = await parseJsonBody<T>(response);

  if (!response.ok) {
    throw new ApiError(
      resolveErrorMessage(data as ApiErrorBody | null, GENERIC_ERROR_MESSAGE),
      response.status,
      resolveFieldErrors(data as ApiErrorBody | null),
      (data as ApiErrorBody | null)?.error?.code ?? (data as ApiErrorBody | null)?.code,
    );
  }

  return data as T;
}

export const ApiServiceClient = (baseUrl: string) => ({
  get: <T>(endpoint: string, options?: RequestInit): Promise<T> =>
    fetcher<T>(`${baseUrl}${endpoint}`, { ...options, method: 'GET' }),

  post: <T>(endpoint: string, body?: unknown, options?: RequestInit): Promise<T> =>
    fetcher<T>(`${baseUrl}${endpoint}`, {
      ...options,
      method: 'POST',
      body: JSON.stringify(body),
    }),

  put: <T>(endpoint: string, body?: unknown, options?: RequestInit): Promise<T> =>
    fetcher<T>(`${baseUrl}${endpoint}`, {
      ...options,
      method: 'PUT',
      body: JSON.stringify(body),
    }),

  patch: <T>(endpoint: string, body?: unknown, options?: RequestInit): Promise<T> =>
    fetcher<T>(`${baseUrl}${endpoint}`, {
      ...options,
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  delete: <T>(endpoint: string, options?: RequestInit): Promise<T> =>
    fetcher<T>(`${baseUrl}${endpoint}`, { ...options, method: 'DELETE' }),
});
