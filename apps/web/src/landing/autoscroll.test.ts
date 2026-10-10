import { describe, expect, it, vi } from "vitest";

import {
  Autoscroll,
  BASE_SPEED_PX_PER_SEC,
  EASE_OUT_RAMP,
  END_SNAP_PX,
  EXIT_GAIN_FLOOR,
  JUMP_DURATION_MS,
  MAX_FRAME_MS,
  SPEED_FACTORS,
  STARTUP_RAMP_MS,
  clamp,
  easeOutQuint,
  exitGain,
  isSpeedFactor,
  nextScrollY,
  smoothRamp,
  startupGain,
  velocityProfile,
  type AutoscrollState,
  type ScrollHost,
} from "./autoscroll";

/** Largo de frame con el que el doble simula al navegador. */
const FRAME_MS = 16;

/**
 * Host falso: el repo no trae jsdom, asi que el motor se prueba contra un
 * doble que reproduce `scrollY`, el reloj y el despacho de eventos de usuario.
 */
function createFakeHost(options: { maxScroll?: number; reducedMotion?: boolean } = {}) {
  const maxScroll = options.maxScroll ?? 10_000;
  let scrollY = 0;
  let clock = 0;
  let queue: ((time: number) => void)[] = [];
  const userHandlers: Array<() => void> = [];
  let detached = false;

  const host: ScrollHost = {
    getScrollY: () => scrollY,
    getMaxScroll: () => maxScroll,
    setScrollY: (y) => {
      scrollY = Math.max(0, Math.min(maxScroll, y));
    },
    onUserInput: (handler) => {
      userHandlers.push(handler);
      return () => {
        detached = true;
      };
    },
    requestFrame: (cb) => {
      queue.push(cb);
      return queue.length;
    },
    cancelFrame: () => {
      queue = [];
    },
    now: () => clock,
    prefersReducedMotion: () => options.reducedMotion ?? false,
  };

  return {
    host,
    get scrollY() {
      return scrollY;
    },
    set scrollY(value: number) {
      scrollY = value;
    },
    get queued() {
      return queue.length;
    },
    get detached() {
      return detached;
    },
    /**
     * Avanza el reloj en cuadros de `FRAME_MS` y ejecuta el pendiente en cada
     * uno, igual que el navegador. Cortar en cuadros y no de un solo golpe
     * importa: el motor integra `dt`, asi que un frame unico de 500 ms
     * devolveria `MAX_FRAME_MS` y no mediria nada.
     */
    advance(ms: number, frameMs: number = FRAME_MS): void {
      let remaining = ms;
      while (remaining > 0) {
        const step = Math.min(frameMs, remaining);
        clock += step;
        remaining -= step;
        const pending = queue;
        queue = [];
        for (const cb of pending) cb(clock);
      }
    },
    emitUserInput(): void {
      for (const handler of userHandlers) handler();
    },
  };
}

describe("clamp", () => {
  it("bounds to the range and survives NaN", () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-5, 0, 10)).toBe(0);
    expect(clamp(50, 0, 10)).toBe(10);
    expect(clamp(Number.NaN, 0, 10)).toBe(0);
  });
});

describe("smoothRamp", () => {
  it("returns 1 for a zero edge instead of dividing by zero", () => {
    expect(smoothRamp(0, 0)).toBe(1);
    expect(smoothRamp(0, 1)).toBe(1);
  });

  it("ramps smoothly from 0 to 1", () => {
    expect(smoothRamp(10, 0)).toBe(0);
    expect(smoothRamp(10, 10)).toBe(1);
    expect(smoothRamp(10, 5)).toBeCloseTo(0.5, 10);
  });
});

describe("easeOutQuint", () => {
  it("pins both ends and decelerates", () => {
    expect(easeOutQuint(0)).toBe(0);
    expect(easeOutQuint(1)).toBe(1);
    // Mas de la mitad del recorrido recorrido en el primer cuarto del tiempo.
    expect(easeOutQuint(0.25)).toBeGreaterThan(0.5);
    expect(easeOutQuint(0.5)).toBeGreaterThan(easeOutQuint(0.25));
  });

  it("clamps out-of-range input", () => {
    expect(easeOutQuint(-3)).toBe(0);
    expect(easeOutQuint(9)).toBe(1);
  });
});

describe("isSpeedFactor", () => {
  it("accepts only the three offered factors", () => {
    expect(SPEED_FACTORS).toEqual([1, 1.5, 2]);
    for (const factor of SPEED_FACTORS) expect(isSpeedFactor(factor)).toBe(true);
    for (const bad of [0, 1.25, 3, "2", null, undefined, Number.NaN]) {
      expect(isSpeedFactor(bad)).toBe(false);
    }
  });
});

describe("startupGain", () => {
  it("starts at zero and reaches one after the ramp", () => {
    expect(startupGain(0)).toBe(0);
    expect(startupGain(STARTUP_RAMP_MS)).toBe(1);
    expect(startupGain(STARTUP_RAMP_MS * 10)).toBe(1);
  });

  it("never returns zero after the very first instant", () => {
    // Si la ganancia se quedara en 0 con el tiempo, el motor nunca arrancaria.
    expect(startupGain(FRAME_MS)).toBeGreaterThan(0);
    expect(startupGain(STARTUP_RAMP_MS / 2)).toBeGreaterThan(0.4);
  });

  it("handles a zero ramp without dividing by zero", () => {
    expect(smoothRamp(0, 1234)).toBe(1);
  });
});

describe("exitGain", () => {
  it("is one far from the end and settles on the floor at it", () => {
    const max = 10_000;
    expect(exitGain(0, max)).toBe(1);
    expect(exitGain(max * 0.5, max)).toBe(1);
    expect(exitGain(max, max)).toBeCloseTo(EXIT_GAIN_FLOOR, 10);
    // El suelo existe para que el final no sea una meseta a 1 px/s.
    expect(exitGain(max, max)).toBeGreaterThan(0.05);
  });

  it("decelerates only inside the declared ramp", () => {
    const max = 10_000;
    expect(exitGain((1 - EASE_OUT_RAMP - 0.02) * max, max)).toBe(1);
    const inside = exitGain((1 - EASE_OUT_RAMP / 2) * max, max);
    expect(inside).toBeGreaterThan(EXIT_GAIN_FLOOR);
    expect(inside).toBeLessThan(1);
  });

  it("falls back on the floor when the page cannot scroll", () => {
    expect(exitGain(0, 0)).toBeCloseTo(EXIT_GAIN_FLOOR, 10);
    expect(exitGain(120, Number.NaN)).toBeCloseTo(EXIT_GAIN_FLOOR, 10);
  });
});

describe("velocityProfile", () => {
  it("is zero at the start, one in the steady part, and on the floor at the end", () => {
    const max = 10_000;
    const steady = STARTUP_RAMP_MS * 10;
    expect(velocityProfile(0, max, 0)).toBe(0);
    expect(velocityProfile(max, max, steady)).toBeCloseTo(EXIT_GAIN_FLOOR, 10);
    expect(velocityProfile(max / 2, max, steady)).toBe(1);
  });

  it("multiplies both gains", () => {
    const max = 10_000;
    // A mitad de camino la rampa de salida ya vale 1, asi que el perfil entero
    // es la ganancia de entrada: es la de salida la que no se puede ver aqui.
    expect(velocityProfile(max / 2, max, STARTUP_RAMP_MS / 2)).toBeCloseTo(
      startupGain(STARTUP_RAMP_MS / 2) * exitGain(max / 2, max),
      10,
    );
    expect(exitGain(max / 2, max)).toBeCloseTo(1, 10);
  });
});

describe("nextScrollY", () => {
  const max = 10_000;
  /** Pasada la rampa de entrada, donde la ganancia es 1 y el maths es lineal. */
  const steady = STARTUP_RAMP_MS * 10;

  it("advances by speed × factor × dt in the steady part of the journey", () => {
    const from = max / 2;
    const next = nextScrollY(from, max, 100, 2, 16, steady);
    expect(next - from).toBeCloseTo((100 * 2 * 16) / 1000, 6);
  });

  it("scales linearly with the speed factor", () => {
    const from = max / 2;
    const one = nextScrollY(from, max, 100, 1, 16, steady) - from;
    const oneAndAHalf = nextScrollY(from, max, 100, 1.5, 16, steady) - from;
    const two = nextScrollY(from, max, 100, 2, 16, steady) - from;
    expect(oneAndAHalf / one).toBeCloseTo(1.5, 10);
    expect(two / one).toBeCloseTo(2, 10);
  });

  it("accelerates over the first frames instead of jumping to full speed", () => {
    const first = nextScrollY(0, max, 100, 1, FRAME_MS, 0);
    const later = nextScrollY(0, max, 100, 1, FRAME_MS, STARTUP_RAMP_MS);
    expect(first).toBeLessThan(later);
    expect(later).toBeCloseTo((100 * FRAME_MS) / 1000, 10);
  });

  it("decelerates into the bottom of the page", () => {
    const outside = max - (EASE_OUT_RAMP + 0.05) * max;
    const inside = max - (EASE_OUT_RAMP / 2) * max;

    const fullGain = nextScrollY(outside, max, 100, 1, 16, steady) - outside;
    const rampedGain = nextScrollY(inside, max, 100, 1, 16, steady) - inside;

    expect(rampedGain).toBeLessThan(fullGain);
    expect(fullGain).toBeCloseTo((100 * 16) / 1000, 10);
    expect(rampedGain).toBeGreaterThan(0);
  });

  it("clamps a long frame instead of teleporting", () => {
    const from = max / 2;
    const capped = nextScrollY(from, max, 100, 1, 5_000, steady) - from;
    expect(capped).toBeCloseTo((100 * MAX_FRAME_MS) / 1000, 6);
  });

  it("never overshoots the bottom and never goes negative", () => {
    const nearBottom = max - 5;
    // No pisa el borde: la rampa de salida frenaria a un pixel por frame, asi
    // que rematar el ultimo tramo es cosa de `Autoscroll` con `END_SNAP_PX`.
    const next = nextScrollY(nearBottom, max, 1000, 2, 16, steady);
    expect(next).toBeLessThanOrEqual(max);
    expect(next).toBeGreaterThan(nearBottom);
    expect(nextScrollY(-100, max, 100, 1, 16, steady)).toBeGreaterThanOrEqual(0);
    expect(nextScrollY(Number.NaN, max, 100, 1, 16, steady)).toBeGreaterThanOrEqual(0);
  });

  it("holds still on a page that does not scroll", () => {
    expect(nextScrollY(0, 0, BASE_SPEED_PX_PER_SEC, 2, 16, steady)).toBe(0);
  });
});

/**
 * Host que cuantiza el destino a pixeles enteros, como hace el navegador con
 * `window.scrollTo`. Es el doble que reproduce el bug de la cola del recorrido.
 *
 * Los accesores se re-declaran a mano: extender con `...inner` evaluaria los
 * getters una vez y `scrollY` quedaria congelado en el valor de arranque.
 */
function createQuantizedHost(maxScroll: number) {
  const inner = createFakeHost({ maxScroll });
  const host: ScrollHost = {
    ...inner.host,
    setScrollY: (y) => inner.host.setScrollY(Math.round(y)),
  };
  return {
    host,
    get scrollY() {
      return inner.scrollY;
    },
    set scrollY(value: number) {
      inner.scrollY = value;
    },
    get queued() {
      return inner.queued;
    },
    advance: (ms: number, frameMs?: number) => inner.advance(ms, frameMs),
    emitUserInput: () => inner.emitUserInput(),
  };
}

describe("sub-pixel accumulation", () => {
  /**
   * El navegador cuantiza `scrollTo` a pixeles enteros. Cerca del final la
   * rampa de salida deja el avance por debajo de un pixel por frame, y si el
   * motor integrara sobre el `scrollY` real cada frame caeria en el mismo
   * pixel: el recorrido se quedaba clavado a un pelo del borde, sin avanzar
   * nunca y sin lanzar excepcion. El motor lleva su propia cuenta en coma
   * flotante justamente para eso.
   */
  it("still reaches the bottom when the host rounds to whole pixels", () => {
    const maxScroll = 4_000;
    const fake = createQuantizedHost(maxScroll);
    const autoscroll = new Autoscroll({ host: fake.host, baseSpeedPxPerSec: 120 });

    autoscroll.play();
    fake.advance(120_000);

    expect(autoscroll.isPlaying()).toBe(false);
    expect(autoscroll.getState().reason).toBe("end");
    expect(fake.scrollY).toBe(maxScroll);
  });

  it("keeps moving when the per-frame delta is far below one pixel", () => {
    const maxScroll = 100_000;
    const fake = createQuantizedHost(maxScroll);
    const autoscroll = new Autoscroll({ host: fake.host, baseSpeedPxPerSec: 20 });

    autoscroll.play();
    fake.advance(STARTUP_RAMP_MS * 2);

    const atRampEnd = fake.scrollY;
    fake.advance(1_000);
    // ~20 px/s * 0.05 s de dt = 1 px por frame, pero con ganancia de salida
    // cae por debajo: sin acumulacion esto se queda en el mismo pixel.
    expect(fake.scrollY).toBeGreaterThan(atRampEnd);
  });

  it("resumes from where the user left the page, not from a stale position", () => {
    const fake = createQuantizedHost(10_000);
    const autoscroll = new Autoscroll({ host: fake.host, baseSpeedPxPerSec: 1000 });

    autoscroll.play();
    fake.advance(100);
    autoscroll.pause();

    // El usuario rebobina a mano.
    fake.scrollY = 1_234;
    autoscroll.play();
    fake.advance(100);

    expect(fake.scrollY).toBeGreaterThan(1_234);
  });

  it("parks the virtual position on the stop it jumped to", () => {
    const fake = createQuantizedHost(10_000);
    const autoscroll = new Autoscroll({
      host: fake.host,
      baseSpeedPxPerSec: 1000,
      stopOffsets: [0, 6_000],
    });

    autoscroll.jumpToStop(1);
    fake.advance(JUMP_DURATION_MS);
    expect(fake.scrollY).toBe(6_000);

    // Y sigue desde ahi, sin recalcular el salto. Hay que pasar la rampa de
    // entrada: antes de eso el avance es sub-pixel a proposito.
    autoscroll.play();
    fake.advance(STARTUP_RAMP_MS * 2);
    expect(fake.scrollY).toBeGreaterThan(6_000);
  });
});

describe("Autoscroll playback", () => {
  it("starts paused and reports manual as the reason", () => {
    const fake = createFakeHost();
    const autoscroll = new Autoscroll({ host: fake.host });
    expect(autoscroll.isPlaying()).toBe(false);
    expect(autoscroll.getState()).toEqual({ playing: false, speed: 1, reason: "manual" });
    expect(fake.queued).toBe(0);
  });

  it("walks the page down over successive frames", () => {
    const fake = createFakeHost();
    const autoscroll = new Autoscroll({ host: fake.host, baseSpeedPxPerSec: 1000 });

    expect(autoscroll.play()).toBe(true);
    expect(fake.queued).toBe(1);

    fake.advance(500);
    const afterOne = fake.scrollY;
    expect(afterOne).toBeGreaterThan(0);

    fake.advance(500);
    expect(fake.scrollY).toBeGreaterThan(afterOne);
    expect(fake.queued).toBe(1);
  });

  it("does not move on its own before play", () => {
    const fake = createFakeHost();
    new Autoscroll({ host: fake.host });
    fake.advance(1000);
    expect(fake.scrollY).toBe(0);
  });

  it("pause stops writing scrollY on later frames", () => {
    const fake = createFakeHost();
    const autoscroll = new Autoscroll({ host: fake.host, baseSpeedPxPerSec: 1000 });

    autoscroll.play();
    fake.advance(100);
    autoscroll.pause();
    const parked = fake.scrollY;

    fake.advance(100);
    fake.advance(100);
    expect(fake.scrollY).toBe(parked);
  });

  it("toggle flips the state both ways", () => {
    const fake = createFakeHost();
    const autoscroll = new Autoscroll({ host: fake.host });

    expect(autoscroll.toggle()).toBe(true);
    expect(autoscroll.isPlaying()).toBe(true);
    expect(autoscroll.toggle()).toBe(false);
    expect(autoscroll.isPlaying()).toBe(false);
  });

  it("stops itself at the bottom of the page", () => {
    const fake = createFakeHost({ maxScroll: 300 });
    const autoscroll = new Autoscroll({ host: fake.host, baseSpeedPxPerSec: 1000 });

    autoscroll.play();
    fake.advance(4_000);

    // Aterriza exactamente en el fondo, no a rengue: la rampa de salida frena y
    // el cierre por `END_SNAP_PX` remata el ultimo tramo.
    expect(fake.scrollY).toBe(300);
    expect(autoscroll.isPlaying()).toBe(false);
    expect(autoscroll.getState().reason).toBe("end");
    expect(fake.queued).toBe(0);
  });

  it("finishes within the snap distance instead of crawling forever", () => {
    const fake = createFakeHost({ maxScroll: 5_000 });
    const autoscroll = new Autoscroll({ host: fake.host, baseSpeedPxPerSec: BASE_SPEED_PX_PER_SEC });

    autoscroll.play();
    fake.advance(120_000);

    expect(fake.scrollY).toBe(5_000);
    expect(autoscroll.getState().reason).toBe("end");
    expect(END_SNAP_PX).toBeGreaterThan(0);
  });

  /**
   * La meseta del final: con la rampa de salida tendiendo a cero, los ultimos
   * pixeles avanzaban a menos de 1 px/s y el recorrido se colgaba dozens de
   * segundos a un pelo del borde. El suelo de la ganancia acota ese rato.
   */
  it("closes the last stretch in bounded time", () => {
    const fake = createFakeHost({ maxScroll: 9_000 });
    const autoscroll = new Autoscroll({ host: fake.host, baseSpeedPxPerSec: BASE_SPEED_PX_PER_SEC });

    // A 200 px del fondo, que es donde la rampa de salida ya manda.
    fake.scrollY = 9_000 - 200;
    autoscroll.play();

    let seconds = 0;
    while (autoscroll.isPlaying() && seconds < 30) {
      fake.advance(1_000);
      seconds += 1;
    }

    expect(autoscroll.isPlaying()).toBe(false);
    expect(fake.scrollY).toBe(9_000);
    // Sin el suelo esta parte se colgaba decenas de segundos (o no Terminaba).
    // El tope holgado corta la regresion sin volverse fragil ante el ancho de
    // banda de los frames.
    expect(seconds).toBeLessThan(12);
  });
});

describe("Autoscroll user decoupling", () => {
  it("pauses on any user input signal, without a jump", () => {
    for (const signal of ["wheel", "touchstart", "keydown"] as const) {
      const fake = createFakeHost();
      const states: AutoscrollState[] = [];
      const autoscroll = new Autoscroll({
        host: fake.host,
        baseSpeedPxPerSec: 1000,
        onChange: (state) => states.push(state),
      });

      autoscroll.play();
      fake.advance(100);
      const before = fake.scrollY;

      fake.emitUserInput();

      expect(autoscroll.isPlaying(), signal).toBe(false);
      expect(autoscroll.getState().reason, signal).toBe("user");
      // "Sin saltos bruscos": la posicion no cambia al pausar, y ningun frame
      // posterior vuelve a escribir scrollY.
      expect(fake.scrollY, signal).toBe(before);
      fake.advance(100);
      expect(fake.scrollY, signal).toBe(before);
      expect(states.at(-1)?.reason, signal).toBe("user");
    }
  });

  it("keeps listening after the user takes over, so play() still works", () => {
    const fake = createFakeHost();
    const autoscroll = new Autoscroll({ host: fake.host, baseSpeedPxPerSec: 1000 });

    autoscroll.play();
    fake.emitUserInput();
    expect(autoscroll.isPlaying()).toBe(false);

    expect(autoscroll.play()).toBe(true);
    fake.advance(100);
    expect(fake.scrollY).toBeGreaterThan(0);
  });

  it("emits one change per transition, not one per frame", () => {
    const fake = createFakeHost();
    const onChange = vi.fn();
    const autoscroll = new Autoscroll({ host: fake.host, onChange });

    autoscroll.play();
    fake.advance(16);
    fake.advance(16);
    fake.advance(16);
    expect(onChange).toHaveBeenCalledTimes(1);

    onChange.mockClear();
    autoscroll.pause();
    autoscroll.pause();
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("detaches its user listener on destroy", () => {
    const fake = createFakeHost();
    const autoscroll = new Autoscroll({ host: fake.host });
    autoscroll.destroy();
    expect(fake.detached).toBe(true);
  });
});

describe("Autoscroll speed", () => {
  it("only accepts the offered factors", () => {
    const fake = createFakeHost();
    const autoscroll = new Autoscroll({ host: fake.host });

    autoscroll.setSpeed(2);
    expect(autoscroll.getState().speed).toBe(2);

    autoscroll.setSpeed(1.5);
    expect(autoscroll.getState().speed).toBe(1.5);

    // Factores fuera de la escala se ignoran en vez de ensuciar el estado.
    autoscroll.setSpeed(3 as never);
    autoscroll.setSpeed(0 as never);
    expect(autoscroll.getState().speed).toBe(1.5);
  });

  it("covers more ground per frame at a higher factor", () => {
    const distance = (speed: 1 | 1.5 | 2): number => {
      const fake = createFakeHost({ maxScroll: 1_000_000 });
      const autoscroll = new Autoscroll({
        host: fake.host,
        speed,
        baseSpeedPxPerSec: 1000,
      });
      autoscroll.play();
      // Un frame largo pero dentro del tope, para medir en el tramo recto.
      fake.advance(MAX_FRAME_MS);
      return fake.scrollY;
    };

    const one = distance(1);
    const oneAndAHalf = distance(1.5);
    const two = distance(2);
    expect(oneAndAHalf).toBeGreaterThan(one);
    expect(two).toBeGreaterThan(oneAndAHalf);
    expect(oneAndAHalf / one).toBeCloseTo(1.5, 6);
    expect(two / one).toBeCloseTo(2, 6);
  });
});

describe("Autoscroll reduced motion", () => {
  it("refuses to autoplay", () => {
    const fake = createFakeHost({ reducedMotion: true });
    const autoscroll = new Autoscroll({ host: fake.host, baseSpeedPxPerSec: 1000 });

    expect(autoscroll.play()).toBe(false);
    expect(autoscroll.isPlaying()).toBe(false);
    expect(autoscroll.getState().reason).toBe("reduced-motion");
    expect(autoscroll.toggle()).toBe(false);
    expect(fake.queued).toBe(0);

    fake.advance(1000);
    expect(fake.scrollY).toBe(0);
  });

  it("re-checks the query on every play, not only at construction", () => {
    let reduced = false;
    const fake = createFakeHost();
    const mutable: ScrollHost = { ...fake.host, prefersReducedMotion: () => reduced };
    const autoscroll = new Autoscroll({ host: mutable });

    expect(autoscroll.play()).toBe(true);
    autoscroll.pause();

    reduced = true;
    expect(autoscroll.play()).toBe(false);
    expect(autoscroll.getState().reason).toBe("reduced-motion");
  });
});

describe("Autoscroll jumpToStop", () => {
  it("interpolates to the stop and parks exactly there", () => {
    const fake = createFakeHost();
    const autoscroll = new Autoscroll({ host: fake.host, stopOffsets: [0, 2_000, 6_000] });

    expect(autoscroll.jumpToStop(1)).toBe(true);
    // Primer frame: ya avanza, pero todavia no llega (curva de salida suave).
    fake.advance(JUMP_DURATION_MS / 4);
    const partial = fake.scrollY;
    expect(partial).toBeGreaterThan(0);
    expect(partial).toBeLessThan(2_000);

    fake.advance(JUMP_DURATION_MS);
    expect(fake.scrollY).toBe(2_000);
    expect(fake.queued).toBe(0);
  });

  it("pauses the cinematic run while jumping", () => {
    const fake = createFakeHost();
    const autoscroll = new Autoscroll({ host: fake.host, stopOffsets: [0, 2_000] });

    autoscroll.play();
    fake.advance(100);
    autoscroll.jumpToStop(1);

    expect(autoscroll.isPlaying()).toBe(false);
    expect(autoscroll.getState().reason).toBe("jump");

    fake.advance(JUMP_DURATION_MS * 2);
    // Termina en la parada, no sigue avanzando por su cuenta.
    expect(fake.scrollY).toBe(2_000);
  });

  it("scrolls backwards just as smoothly", () => {
    const fake = createFakeHost();
    const autoscroll = new Autoscroll({ host: fake.host, stopOffsets: [0, 5_000] });

    autoscroll.jumpToStop(1);
    fake.advance(JUMP_DURATION_MS);
    expect(fake.scrollY).toBe(5_000);

    autoscroll.jumpToStop(0);
    fake.advance(JUMP_DURATION_MS / 4);
    expect(fake.scrollY).toBeLessThan(5_000);
    fake.advance(JUMP_DURATION_MS);
    expect(fake.scrollY).toBe(0);
  });

  it("refuses unknown or fractional stops", () => {
    const fake = createFakeHost();
    const autoscroll = new Autoscroll({ host: fake.host, stopOffsets: [0, 2_000] });

    expect(autoscroll.jumpToStop(7)).toBe(false);
    expect(autoscroll.jumpToStop(-1)).toBe(false);
    expect(autoscroll.jumpToStop(1.5)).toBe(false);
    expect(autoscroll.jumpToStop(Number.NaN)).toBe(false);
    expect(fake.scrollY).toBe(0);
  });

  it("refuses to jump when no offsets were registered", () => {
    const fake = createFakeHost();
    const autoscroll = new Autoscroll({ host: fake.host });
    expect(autoscroll.jumpToStop(0)).toBe(false);
  });

  it("refuses to jump on a page that does not scroll", () => {
    const fake = createFakeHost({ maxScroll: 0 });
    const autoscroll = new Autoscroll({ host: fake.host, stopOffsets: [0, 100] });
    expect(autoscroll.jumpToStop(1)).toBe(false);
  });

  it("clamps an offset past the bottom instead of overshooting", () => {
    const fake = createFakeHost({ maxScroll: 5_000 });
    const autoscroll = new Autoscroll({ host: fake.host, stopOffsets: [0, 9_999] });

    autoscroll.jumpToStop(1);
    fake.advance(JUMP_DURATION_MS);
    expect(fake.scrollY).toBe(5_000);
  });

  it("does not overshoot on a zero-length jump", () => {
    const fake = createFakeHost();
    const autoscroll = new Autoscroll({ host: fake.host, stopOffsets: [0, 0] });

    expect(autoscroll.jumpToStop(1)).toBe(true);
    expect(fake.scrollY).toBe(0);
    expect(fake.queued).toBe(0);
  });

  it("cancels the interpolation when play resumes mid flight", () => {
    const fake = createFakeHost();
    const autoscroll = new Autoscroll({ host: fake.host, stopOffsets: [0, 4_000] });

    autoscroll.jumpToStop(1);
    fake.advance(JUMP_DURATION_MS / 4);
    const midway = fake.scrollY;

    autoscroll.play();
    expect(autoscroll.isPlaying()).toBe(true);

    fake.advance(JUMP_DURATION_MS);
    // Si el salto siguiera vivo, el recorrido terminaria clavado en 4.000.
    expect(fake.scrollY).toBeGreaterThan(midway);
    expect(fake.scrollY).not.toBe(4_000);
  });

  it("picks up new offsets after a resize", () => {
    const fake = createFakeHost();
    const autoscroll = new Autoscroll({ host: fake.host, stopOffsets: [0, 1_000] });

    autoscroll.jumpToStop(1);
    fake.advance(JUMP_DURATION_MS);
    expect(fake.scrollY).toBe(1_000);

    autoscroll.setStopOffsets([0, 3_000]);
    autoscroll.jumpToStop(1);
    fake.advance(JUMP_DURATION_MS);
    expect(fake.scrollY).toBe(3_000);
  });
});