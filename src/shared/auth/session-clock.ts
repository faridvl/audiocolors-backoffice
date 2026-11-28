const CLOCK_OFFSET_KEY = 'SESSION_CLOCK_OFFSET_MS';

/** Guarda cuánto difiere el reloj del servidor del local; sin almacenamiento, el desfase es 0. */
export const saveClockOffset = (offsetMs: number): void => {
  try {
    window.localStorage.setItem(CLOCK_OFFSET_KEY, String(offsetMs));
  } catch {
    // Almacenamiento bloqueado: se sigue con el reloj local.
  }
};

export const readClockOffset = (): number => {
  try {
    const stored = Number(window.localStorage.getItem(CLOCK_OFFSET_KEY));
    return Number.isFinite(stored) ? stored : 0;
  } catch {
    return 0;
  }
};

/** Hora actual según el servidor, a partir del desfase guardado al recibir el último token. */
export const getServerNow = (): number => Date.now() + readClockOffset();
