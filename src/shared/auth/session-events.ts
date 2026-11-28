/** El fetcher avisa que el API rechazó el token; el vigilante de sesión abre el aviso. */
export const SESSION_EXPIRED_EVENT = 'session-expired';

let activeWatchers = 0;

export const registerSessionWatcher = (): (() => void) => {
  activeWatchers += 1;
  return () => {
    activeWatchers -= 1;
  };
};

/** Devuelve false si no hay vigilante montado (p. ej. el login) y nadie atendió el aviso. */
export const notifySessionExpired = (): boolean => {
  if (typeof window === 'undefined' || activeWatchers === 0) return false;
  window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  return true;
};

let isClosing = false;

/**
 * La sesión se está cerrando a propósito (cerrar sesión, "Iniciar sesión" tras expirar): ni la
 * guarda de cambios sin guardar ni el vigilante deben interponerse.
 */
export const markSessionClosing = (): void => {
  isClosing = true;
};

export const resetSessionClosing = (): void => {
  isClosing = false;
};

export const isSessionClosing = (): boolean => isClosing;
