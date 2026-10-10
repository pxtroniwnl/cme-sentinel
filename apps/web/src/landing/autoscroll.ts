export const SPEED_FACTORS = [1, 1.5, 2] as const;
export type SpeedFactor = (typeof SPEED_FACTORS)[number];

/** Velocidad base del recorrido automatico, en px por segundo a factor 1. */
export const BASE_SPEED_PX_PER_SEC = 110;

/**
 * Tope del `dt` que se integra por frame. Sin esto, volver a la pestana tras
 * 30 s de fondo daria un salto de 3.300 px de golpe.
 */
export const MAX_FRAME_MS = 50;

/** Duracion del salto a una parada, en la curva de B7. */
export const JUMP_DURATION_MS = 700;

/**
 * La rampa de ENTRADA va por tiempo, no por posicion: una rampa por posicion
 * vale 0 justo en `scrollY = 0`, o sea que el recorrido nunca arrancaria.
 * La de SALIDA si va por posicion, para frenar antes del final.
 */
export const STARTUP_RAMP_MS = 1400;
export const EASE_OUT_RAMP = 0.06;

/**
 * Suelo de la ganancia de salida. Sin ella la rampa tiende a cero y los
 * ultimos decenas de pixeles del recorrido avanzaban a menos de 1 px/s: el
 * final se colgaba en una meseta larguisima en vez de asentarse. Con el suelo
 * la frenada sigue siendo visible (de 100 % a 15 %) pero acotada en el tiempo.
 */
export const EXIT_GAIN_FLOOR = 0.15;

/**
 * Distancia al final a la que se cierra el recorrido de un golpe. Sin esto la
 * rampa de salida deja al motor rengueando a menos de un pixel por frame.
 */
export const END_SNAP_PX = 24;

export type PauseReason =
  | "user"
  | "jump"
  | "end"
  | "reduced-motion"
  | "manual"
  | "destroyed";

export interface AutoscrollState {
  playing: boolean;
  speed: SpeedFactor;
  reason: PauseReason;
}

export interface ScrollHost {
  getScrollY(): number;
  getMaxScroll(): number;
  setScrollY(y: number): void;
  /** Registra el listener de takeover del usuario (wheel, touchstart, keydown). */
  onUserInput(handler: () => void): () => void;
  requestFrame(cb: (timeMs: number) => void): number;
  cancelFrame(handle: number): void;
  now(): number;
  prefersReducedMotion(): boolean;
}

export interface AutoscrollOptions {
  host: ScrollHost;
  speed?: SpeedFactor;
  baseSpeedPxPerSec?: number;
  jumpDurationMs?: number;
  /** Offsets de scroll de cada parada, en pixeles. Los registra `main.ts`. */
  stopOffsets?: readonly number[];
  onChange?: (state: AutoscrollState) => void;
}

export function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  return value < min ? min : value > max ? max : value;
}

export function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

/** Smoothstep con bordes iguales: devuelve 0 y no divide por cero. */
export function smoothRamp(edge: number, x: number): number {
  if (edge <= 0) return 1;
  const t = clamp01(x / edge);
  return t * t * (3 - 2 * t);
}

/** Equivalente practico de `cubic-bezier(0.32, 0.72, 0, 1)` (B7). */
export function easeOutQuint(t: number): number {
  const x = clamp01(t);
  return 1 - (1 - x) ** 5;
}

/** Ganancia de entrada: de 0 a 1 durante los primeros `STARTUP_RAMP_MS`. */
export function startupGain(elapsedMs: number): number {
  return smoothRamp(STARTUP_RAMP_MS, elapsedMs);
}

/** Ganancia de salida: 1 lejos del final, `EXIT_GAIN_FLOOR` al llegar a el. */
export function exitGain(position: number, maxScroll: number): number {
  if (!Number.isFinite(maxScroll) || maxScroll <= 0) return EXIT_GAIN_FLOOR;
  const t = smoothRamp(EASE_OUT_RAMP, 1 - clamp01(position / maxScroll));
  return EXIT_GAIN_FLOOR + (1 - EXIT_GAIN_FLOOR) * t;
}

/**
 * Ganancia total de velocidad en [0,1]: entra desde 0 al arrancar y se asienta
 * en el suelo de salida al final, con el tramo recto en 1. Por eso el recorrido
 * entra suave, corre recto y frena, en vez de arrancar y topar contra el borde.
 */
export function velocityProfile(
  position: number,
  maxScroll: number,
  elapsedMs: number,
): number {
  return startupGain(elapsedMs) * exitGain(position, maxScroll);
}

/**
 * Siguiente posicion de scroll. Funcion pura: es la que se testea sin DOM.
 * `dt` se limita a `MAX_FRAME_MS` para que un frame perdido no de un salto.
 */
export function nextScrollY(
  current: number,
  maxScroll: number,
  baseSpeedPxPerSec: number,
  factor: number,
  dtMs: number,
  elapsedMs: number = Number.POSITIVE_INFINITY,
): number {
  if (!Number.isFinite(maxScroll) || maxScroll <= 0) return Math.max(0, current);
  const gain = velocityProfile(current, maxScroll, elapsedMs);
  const dt = clamp(dtMs, 0, MAX_FRAME_MS);
  const delta = (baseSpeedPxPerSec * factor * gain * dt) / 1000;
  return clamp(current + delta, 0, maxScroll);
}

export function isSpeedFactor(value: unknown): value is SpeedFactor {
  return typeof value === "number" && (SPEED_FACTORS as readonly number[]).includes(value);
}

export class Autoscroll {
  private readonly host: ScrollHost;
  private readonly baseSpeed: number;
  private readonly jumpDurationMs: number;
  private readonly onChange?: (state: AutoscrollState) => void;

  private speed: SpeedFactor;
  private playing = false;
  private reason: PauseReason = "manual";
  private handle: number | null = null;
  private lastTime = 0;
  private detachUser: (() => void) | null = null;
  private stopOffsets: readonly number[];
  private jumpFrom: number | null = null;
  private jumpTo = 0;
  private jumpStart = 0;
  private playStartedAt = 0;
  /**
   * Posicion virtual del recorrido, en coma flotante.
   *
   * No se puede integrar sobre `window.scrollY`: el navegador cuantiza el
   * destino a pixeles enteros, asi que cerca del final (donde la rampa de
   * salida deja el avance por debajo de un pixel) cada frame redondeaba al
   * mismo pixel y el recorrido se quedaba clavado a un pelo del borde, para
   * siempre. Llevar la cuenta aqui mantiene el avance siempre monotono.
   */
  private position = 0;

  constructor(options: AutoscrollOptions) {
    this.host = options.host;
    this.baseSpeed = options.baseSpeedPxPerSec ?? BASE_SPEED_PX_PER_SEC;
    this.jumpDurationMs = options.jumpDurationMs ?? JUMP_DURATION_MS;
    this.onChange = options.onChange;
    this.stopOffsets = options.stopOffsets ?? [];
    this.speed = isSpeedFactor(options.speed) ? options.speed : 1;

    this.detachUser = this.host.onUserInput(() => {
      this.pause("user");
    });

    if (this.host.prefersReducedMotion()) {
      this.reason = "reduced-motion";
    }
  }

  /** Reemplaza los offsets de parada (resize los cambia). */
  setStopOffsets(offsets: readonly number[]): void {
    this.stopOffsets = offsets;
  }

  getState(): AutoscrollState {
    return { playing: this.playing, speed: this.speed, reason: this.reason };
  }

  isPlaying(): boolean {
    return this.playing;
  }

  /** Devuelve `false` si el autoscroll esta bloqueado por reduced motion. */
  play(): boolean {
    if (this.host.prefersReducedMotion()) {
      this.reason = "reduced-motion";
      this.emit();
      return false;
    }
    if (this.playing) return true;

    this.cancelFrame();
    this.jumpFrom = null;
    this.playing = true;
    this.reason = "manual";
    this.lastTime = this.host.now();
    this.playStartedAt = this.lastTime;
    // La cuenta arranca donde realmente esta la pagina: si el usuario mano por
    // encima y volvio a darle play, no se hereda un desfase viejo.
    this.position = clamp(this.host.getScrollY(), 0, this.host.getMaxScroll());
    this.emit();
    this.schedule();
    return true;
  }

  pause(reason: PauseReason = "manual"): void {
    this.cancelFrame();
    this.jumpFrom = null;
    this.playing = false;
    this.reason = reason;
    this.emit();
  }

  toggle(): boolean {
    if (this.playing) {
      this.pause("manual");
      return false;
    }
    return this.play();
  }

  setSpeed(factor: SpeedFactor): void {
    if (!isSpeedFactor(factor) || factor === this.speed) return;
    this.speed = factor;
    this.emit();
  }

  /**
   * Interpola hacia el offset de la parada. Pausa el recorrido: es una accion
   * del usuario, igual que el takeover por wheel o teclado.
   */
  jumpToStop(stopIndex: number): boolean {
    if (!Number.isInteger(stopIndex)) return false;
    const target = this.stopOffsets[stopIndex];
    if (target === undefined || !Number.isFinite(target)) return false;

    const maxScroll = this.host.getMaxScroll();
    if (!Number.isFinite(maxScroll) || maxScroll <= 0) return false;

    this.cancelFrame();
    this.playing = false;
    this.reason = "jump";
    this.emit();

    const from = clamp(this.host.getScrollY(), 0, maxScroll);
    const to = clamp(target, 0, maxScroll);
    this.position = from;
    if (Math.abs(to - from) < 0.5) {
      this.host.setScrollY(to);
      return true;
    }

    this.jumpFrom = from;
    this.jumpTo = to;
    this.jumpStart = this.host.now();
    this.lastTime = this.jumpStart;
    this.schedule();
    return true;
  }

  destroy(): void {
    this.detachUser?.();
    this.detachUser = null;
    this.cancelFrame();
    this.playing = false;
    this.reason = "destroyed";
    this.emit();
  }

  private schedule(): void {
    if (this.handle !== null) return;
    this.handle = this.host.requestFrame((time) => this.onFrame(time));
  }

  private cancelFrame(): void {
    if (this.handle === null) return;
    this.host.cancelFrame(this.handle);
    this.handle = null;
  }

  private onFrame(time: number): void {
    this.handle = null;
    const dt = time - this.lastTime;
    this.lastTime = time;

    if (this.jumpFrom !== null) {
      const elapsed = time - this.jumpStart;
      if (this.jumpDurationMs <= 0 || elapsed >= this.jumpDurationMs) {
        this.position = this.jumpTo;
        this.host.setScrollY(this.jumpTo);
        this.jumpFrom = null;
        return;
      }
      const eased = easeOutQuint(elapsed / this.jumpDurationMs);
      this.position = this.jumpFrom + (this.jumpTo - this.jumpFrom) * eased;
      this.host.setScrollY(this.position);
      this.schedule();
      return;
    }

    if (!this.playing) return;

    const maxScroll = this.host.getMaxScroll();
    this.position = nextScrollY(
      this.position,
      maxScroll,
      this.baseSpeed,
      this.speed,
      dt,
      time - this.playStartedAt,
    );
    this.host.setScrollY(this.position);

    if (maxScroll > 0 && maxScroll - this.position <= END_SNAP_PX) {
      // La rampa de salida frena justo antes del borde; este es el frame que
      // cierra el recorrido, para no quedar a rengue por debajo del pixel.
      this.position = maxScroll;
      this.host.setScrollY(maxScroll);
      this.playing = false;
      this.reason = "end";
      this.emit();
      return;
    }
    this.schedule();
  }

  private emit(): void {
    this.onChange?.(this.getState());
  }
}