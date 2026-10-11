export interface RefreshQueueOptions {
  load: () => Promise<void>;
  /** Cadencia mínima en modo reproducción (ms). */
  minIntervalMs: number;
  /** Espera tras el último evento de arrastre (ms). */
  debounceMs: number;
}

export interface RefreshQueue {
  /** Arrastre del scrub: espera a que el usuario deje de moverse. */
  request(): void;
  /** Reproducción/carga inicial: solo si ya paso `minIntervalMs`. */
  requestIfDue(): void;
  readonly inFlight: boolean;
}

/**
 * Cola de refresco de un recurso caro (posiciones SGP4) detras de un control
 * que cambia mas rapido de lo que el servidor responde.
 *
 * Reglas:
 * - nunca hay dos cargas en vuelo a la vez (la respuesta mas rapida no debe
 *   pisar a la más nueva);
 * - si llegan pedidos mientras carga, se ejecuta exactamente uno mas al
 *   terminar, con el estado ya actualizado;
 * - `request()` acumula (debounce) para no martillar el endpoint mientras el
 *   usuario arrastra el scrub.
 */
export function createRefreshQueue(options: RefreshQueueOptions): RefreshQueue {
  const { load, minIntervalMs, debounceMs } = options;
  let inFlight = false;
  let queued = false;
  let lastRun = -Infinity;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const run = (): void => {
    if (inFlight) {
      queued = true;
      return;
    }
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    inFlight = true;
    queued = false;
    lastRun = Date.now();
    void load()
      .catch(() => undefined)
      .finally(() => {
        inFlight = false;
        if (queued) {
          queued = false;
          run();
        }
      });
  };

  return {
    request(): void {
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        run();
      }, debounceMs);
    },
    requestIfDue(): void {
      if (Date.now() - lastRun >= minIntervalMs) run();
    },
    get inFlight(): boolean {
      return inFlight;
    },
  };
}
