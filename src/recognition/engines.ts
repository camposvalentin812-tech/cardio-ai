/**
 * Máquinas de estado genéricas para detectar las fases de un movimiento.
 * Cada ejercicio las configura con su propia señal, umbrales y reglas.
 */

export type Severity = 'invalid' | 'tip' | 'pause';
export interface Issue { key: string; severity: Severity }

export interface RepEvent {
  valid: boolean;
  reasons: string[]; // claves de error
  side?: 'L' | 'R';
  durationMs: number;
}

export interface EngineInput {
  L?: number; R?: number; v?: number;
  vec?: [number, number];
  vecL?: [number, number]; vecR?: [number, number];
  issues: Issue[];
}
export interface EngineOutput { progress: number; phase: string; event?: RepEvent; activeSide?: 'L' | 'R' }

export interface Engine {
  update(inp: EngineInput, t: number): EngineOutput;
  reset(): void;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Recolecta errores "invalid" durante una repetición en curso. */
class IssueBag {
  set = new Set<string>();
  add(issues: Issue[]) { for (const i of issues) if (i.severity === 'invalid') this.set.add(i.key); }
  clear() { this.set.clear(); }
  list() { return [...this.set]; }
}

// ─────────────────────────────────────────────────────────────
// 1) Subir–volver (alternado o bilateral)
// ─────────────────────────────────────────────────────────────
export interface RiseReturnCfg {
  channels: ('L' | 'R' | 'v')[];
  up: number; // umbral de amplitud objetivo
  start: number; // inicio de intento
  rest: number; // regreso a reposo
  otherMax?: number; // el otro lado debe quedarse por debajo
  requireAlternate?: boolean;
  minRepMs: number;
  maxRepMs: number;
  incompleteFrac?: number; // pico mínimo (fracción de up) para registrar intento incompleto
  minPeakHoldMs?: number;
}

export class RiseReturnEngine implements Engine {
  private state: 'rest' | 'rising' | 'returning' | 'waitRest' = 'rest';
  private active: 'L' | 'R' | 'v' = 'v';
  private tStart = 0;
  private peak = 0;
  private reachedUp = false;
  private tUp = 0;
  private shown = 0;
  private lastSide: 'L' | 'R' | 'v' | null = null;
  private base: Record<string, number> = { L: 0, R: 0, v: 0 };
  private prevRaw: Record<string, number> = {};
  private stillFrames: Record<string, number> = {};
  private bag = new IssueBag();
  constructor(private c: RiseReturnCfg) {}

  /** Tolerancia para considerar alcanzado el objetivo (ruido de la cámara). */
  static PEAK_TOL = 0.93;
  /** Nivel de regreso: no hace falta volver exactamente a la posición calibrada. */
  private get returnLevel() { return Math.max(this.c.rest, this.c.up * 0.4); }

  reset() { this.state = 'rest'; this.bag.clear(); this.reachedUp = false; this.peak = 0; this.shown = 0; }

  update(inp: EngineInput, t: number): EngineOutput {
    const c = this.c;
    const raw = (ch: 'L' | 'R' | 'v') => (ch === 'v' ? inp.v : inp[ch]) ?? 0;
    // señal relativa a la línea de base (auto-cero lento en reposo: compensa pequeños
    // cambios de postura o de posición respecto de la calibración)
    const sig = (ch: 'L' | 'R' | 'v') => raw(ch) - this.base[ch];
    const upEff = c.up * RiseReturnEngine.PEAK_TOL;
    let event: RepEvent | undefined;

    // solo se reajusta cuando la persona está quieta en reposo (≈0,5 s estable),
    // nunca durante una serie continua de repeticiones
    for (const ch of c.channels) {
      const r = raw(ch);
      const still = Math.abs(r - (this.prevRaw[ch] ?? r)) < c.up * 0.03 && r - this.base[ch] < c.start;
      this.stillFrames[ch] = still && this.state !== 'rising' && this.state !== 'returning' ? (this.stillFrames[ch] ?? 0) + 1 : 0;
      this.prevRaw[ch] = r;
      if (this.stillFrames[ch] > 15) {
        const lim = c.up * 0.35;
        this.base[ch] = Math.max(-lim, Math.min(lim, this.base[ch] + (r - this.base[ch]) * 0.05));
      }
    }

    if (this.state === 'waitRest') {
      if (c.channels.every((ch) => sig(ch) < this.returnLevel)) this.state = 'rest';
      return { progress: 0, phase: 'reposo' };
    }

    if (this.state === 'rest') {
      let best: 'L' | 'R' | 'v' = c.channels[0];
      for (const ch of c.channels) if (sig(ch) > sig(best)) best = ch;
      if (sig(best) > c.start) {
        this.state = 'rising';
        this.active = best;
        this.tStart = t;
        this.peak = sig(best);
        this.reachedUp = false;
        this.shown = 0;
        this.bag.clear();
      } else {
        return { progress: 0, phase: 'reposo' };
      }
    }

    const v = sig(this.active);
    this.peak = Math.max(this.peak, v);
    this.bag.add(inp.issues);
    if (c.otherMax !== undefined && this.active !== 'v') {
      const other = this.active === 'L' ? 'R' : 'L';
      if (c.channels.includes(other) && sig(other) > c.otherMax) this.bag.set.add('both');
    }

    if (t - this.tStart > c.maxRepMs) {
      this.state = 'waitRest';
      return { progress: 0, phase: 'reposo', event: { valid: false, reasons: ['timeout'], durationMs: t - this.tStart, side: this.sideOf() } };
    }

    // la barra solo avanza dentro de una repetición (no retrocede por el temblor de los puntos)
    const show = (p: number) => { this.shown = Math.max(this.shown, p); return this.shown; };

    if (this.state === 'rising') {
      if (v >= upEff && !this.reachedUp) { this.reachedUp = true; this.tUp = t; }
      const holdOk = !c.minPeakHoldMs || t - this.tUp >= c.minPeakHoldMs;
      if (this.reachedUp && holdOk && v < this.peak - (this.peak - this.returnLevel) * 0.15) this.state = 'returning';
      else if (!this.reachedUp && (v < c.rest || (this.peak - v > c.up * 0.3 && v < c.start))) {
        const frac = c.incompleteFrac ?? 0.6;
        if (this.peak >= c.up * frac) {
          event = { valid: false, reasons: ['amplitude', ...this.bag.list()], durationMs: t - this.tStart, side: this.sideOf() };
        }
        this.state = 'rest';
        this.shown = 0;
        return { progress: 0, phase: 'reposo', event };
      }
      if (this.state === 'rising') {
        const pr = this.reachedUp ? 0.7 : 0.7 * clamp01((v - c.rest) / (upEff - c.rest));
        return { progress: this.reachedUp ? show(0.7) : pr, phase: this.reachedUp ? 'pico' : 'subida', activeSide: this.sideOf() };
      }
    }

    // returning
    if (v >= Math.max(upEff, this.peak)) { this.state = 'rising'; return { progress: show(0.7), phase: 'pico', activeSide: this.sideOf() }; }
    if (v <= this.returnLevel) {
      const dur = t - this.tStart;
      const reasons = this.bag.list();
      if (dur < c.minRepMs) reasons.push('tooFast');
      if (c.requireAlternate && this.active !== 'v' && this.lastSide === this.active) reasons.push('alternate');
      event = { valid: reasons.length === 0, reasons, durationMs: dur, side: this.sideOf() };
      this.lastSide = this.active;
      this.state = 'rest';
      this.shown = 0;
      return { progress: 1, phase: 'completa', event };
    }
    const top = Math.max(upEff, Math.min(this.peak, c.up * 1.5));
    return { progress: show(0.7 + 0.3 * clamp01((top - v) / (top - this.returnLevel))), phase: 'regreso', activeSide: this.sideOf() };
  }

  private sideOf() { return this.active === 'v' ? undefined : this.active; }
}

// ─────────────────────────────────────────────────────────────
// 2) Oscilación entre extremos (pasos laterales, ciclos verticales)
// ─────────────────────────────────────────────────────────────
export interface OscillationCfg {
  amp: number; // desviación mínima respecto del centro
  crossingsPerRep: number; // 1 = cada traslado; 2 = ida y vuelta
  centerAlpha: number; // adaptación del centro (0 = fijo)
  minRepMs: number;
  maxRepMs: number;
  channel?: 'v' | 'L' | 'R';
}

export class OscillationEngine implements Engine {
  private center: number | null = null;
  private lastExtreme: -1 | 0 | 1 = 0;
  private crossings = 0;
  private tStart = 0;
  private bag = new IssueBag();
  constructor(private c: OscillationCfg) {}
  reset() { this.center = null; this.lastExtreme = 0; this.crossings = 0; this.bag.clear(); }

  update(inp: EngineInput, t: number): EngineOutput {
    const c = this.c;
    const v = inp[c.channel ?? 'v'] ?? 0;
    if (this.center === null) { this.center = v; this.tStart = t; }
    this.center += (v - this.center) * c.centerAlpha;
    const dev = v - this.center;
    if (this.lastExtreme !== 0) this.bag.add(inp.issues);
    let event: RepEvent | undefined;

    const hit = dev >= c.amp ? 1 : dev <= -c.amp ? -1 : 0;
    if (hit !== 0 && hit !== this.lastExtreme) {
      if (this.lastExtreme === 0) {
        this.tStart = t;
        this.bag.clear();
        // en ciclos de ida y vuelta, llegar al primer extremo ya es medio ciclo
        if (c.crossingsPerRep > 1) this.crossings = 1;
      } else {
        this.crossings++;
        if (this.crossings >= c.crossingsPerRep) {
          const dur = t - this.tStart;
          const reasons = this.bag.list();
          if (dur < c.minRepMs) reasons.push('tooFast');
          if (dur > c.maxRepMs) reasons.push('timeout');
          event = { valid: reasons.length === 0, reasons, durationMs: dur };
          this.crossings = 0;
          this.tStart = t;
          this.bag.clear();
        }
      }
      this.lastExtreme = hit as -1 | 1;
    }
    if (this.lastExtreme !== 0 && t - this.tStart > c.maxRepMs * 1.5) {
      // inactividad: reinicia el ciclo
      this.lastExtreme = 0; this.crossings = 0; this.bag.clear();
    }
    if (event) return { progress: 1, phase: 'completa', event };
    if (this.lastExtreme === 0) return { progress: 0, phase: 'reposo' };
    const frac = clamp01((-this.lastExtreme * dev + c.amp) / (2 * c.amp));
    return { progress: clamp01((this.crossings + frac) / c.crossingsPerRep) * 0.98, phase: 'movimiento' };
  }
}

// ─────────────────────────────────────────────────────────────
// 3) Secuencia de dos fases (puntas → talones)
// ─────────────────────────────────────────────────────────────
export interface TwoPhaseCfg { T: number; rest: number; minRepMs: number; maxRepMs: number }

export class TwoPhaseEngine implements Engine {
  private stage: 0 | 1 | 2 = 0; // 0 reposo, 1 primera fase alcanzada, 2 segunda fase alcanzada
  private first: -1 | 1 = 1;
  private tStart = 0;
  private bag = new IssueBag();
  constructor(private c: TwoPhaseCfg) {}
  reset() { this.stage = 0; this.bag.clear(); }

  update(inp: EngineInput, t: number): EngineOutput {
    const c = this.c;
    const d = inp.v ?? 0;
    if (this.stage > 0) this.bag.add(inp.issues);
    if (this.stage > 0 && t - this.tStart > c.maxRepMs) {
      this.stage = 0;
      return { progress: 0, phase: 'reposo', event: { valid: false, reasons: ['timeout'], durationMs: t - this.tStart } };
    }
    if (this.stage === 0) {
      if (Math.abs(d) >= c.T) { this.stage = 1; this.first = d > 0 ? 1 : -1; this.tStart = t; this.bag.clear(); }
      else return { progress: 0.4 * clamp01(Math.abs(d) / c.T), phase: 'reposo' };
    }
    if (this.stage === 1) {
      if (this.first * d <= -c.T * 0.93) this.stage = 2;
      else return { progress: 0.4 + 0.4 * clamp01((c.T - this.first * d) / (2 * c.T)), phase: 'fase 1' };
    }
    // stage 2: volver a neutro
    if (Math.abs(d) <= Math.max(c.rest, c.T * 0.4) || this.first * d > 0) {
      const dur = t - this.tStart;
      const reasons = this.bag.list();
      if (dur < c.minRepMs) reasons.push('tooFast');
      this.stage = Math.abs(d) >= c.T ? 1 : 0;
      if (this.stage === 1) { this.first = d > 0 ? 1 : -1; this.tStart = t; this.bag.clear(); }
      return { progress: 1, phase: 'completa', event: { valid: reasons.length === 0, reasons, durationMs: dur } };
    }
    return { progress: 0.8 + 0.2 * clamp01((c.T - Math.abs(d)) / (c.T - Math.max(c.rest, c.T * 0.4))), phase: 'fase 2' };
  }
}

// ─────────────────────────────────────────────────────────────
// 4) Trayectoria circular (círculos de hombros / tobillos)
// ─────────────────────────────────────────────────────────────
export interface CircleCfg { minR: number; minRepMs: number; maxRepMs: number; centerAlpha: number; vecKey?: 'vec' | 'vecL' | 'vecR'; side?: 'L' | 'R' }

export class CircleEngine implements Engine {
  private cx: number | null = null;
  private cy = 0;
  private prevA: number | null = null;
  private acc = 0;
  private back = 0;
  private tStart = 0;
  private bag = new IssueBag();
  constructor(private c: CircleCfg) {}
  reset() { this.cx = null; this.prevA = null; this.acc = 0; this.back = 0; this.bag.clear(); }

  update(inp: EngineInput, t: number): EngineOutput {
    const c = this.c;
    const vec = inp[c.vecKey ?? 'vec'];
    if (!vec) return { progress: 0, phase: 'reposo' };
    const [x, y] = vec;
    if (this.cx === null) { this.cx = x; this.cy = y; }
    this.cx += (x - this.cx) * c.centerAlpha;
    this.cy += (y - this.cy) * c.centerAlpha;
    const dx = x - this.cx, dy = y - this.cy;
    const r = Math.hypot(dx, dy);
    const target = Math.PI * 2 * 0.85;
    if (r < c.minR) {
      this.prevA = null;
      this.acc *= 0.97; // decae si el movimiento se detiene
      if (Math.abs(this.acc) < 0.2) { this.acc = 0; this.bag.clear(); }
      return { progress: Math.abs(this.acc) / target, phase: Math.abs(this.acc) > 0 ? 'movimiento' : 'reposo' };
    }
    const a = Math.atan2(dy, dx);
    if (this.prevA !== null) {
      let d = a - this.prevA;
      if (d > Math.PI) d -= 2 * Math.PI;
      if (d < -Math.PI) d += 2 * Math.PI;
      if (Math.abs(d) > 1.6) { this.prevA = a; return { progress: Math.abs(this.acc) / target, phase: 'movimiento' }; } // salto (ruido o línea recta)
      if (this.acc === 0) { this.tStart = t; this.bag.clear(); }
      if (this.acc !== 0 && Math.sign(d) !== Math.sign(this.acc)) {
        this.back += Math.abs(d);
        if (this.back > 1.0) { this.acc = 0; this.back = 0; this.bag.clear(); }
      } else {
        this.back = Math.max(0, this.back - Math.abs(d) * 0.5);
        this.acc += d;
      }
    }
    this.prevA = a;
    this.bag.add(inp.issues);
    if (Math.abs(this.acc) >= target) {
      const dur = t - this.tStart;
      const reasons = this.bag.list();
      if (dur < c.minRepMs) reasons.push('tooFast');
      if (dur > c.maxRepMs) reasons.push('timeout');
      // el excedente se arrastra: las vueltas siguientes requieren 360° completos
      this.acc -= Math.sign(this.acc) * Math.PI * 2;
      this.tStart = t;
      this.bag.clear();
      return { progress: 1, phase: 'completa', event: { valid: reasons.length === 0, reasons, durationMs: dur, side: c.side } };
    }
    return { progress: Math.abs(this.acc) / target, phase: 'movimiento' };
  }
}

/**
 * Combina varios motores (p. ej. uno por brazo o por tobillo).
 * dedupeMs: si dos motores detectan una repetición casi al mismo tiempo
 * (p. ej. MediaPipe superpuso ambos brazos en la vista lateral) se cuenta una sola.
 */
export class MultiEngine implements Engine {
  private lastEventT = -Infinity;
  constructor(private engines: Engine[], private dedupeMs = 0) {}
  reset() { this.engines.forEach((e) => e.reset()); }
  update(inp: EngineInput, t: number): EngineOutput {
    let best: EngineOutput = { progress: 0, phase: 'reposo' };
    for (const e of this.engines) {
      const o = e.update(inp, t);
      if (o.event && !best.event) best = o;
      else if (!best.event && o.progress > best.progress) best = o;
    }
    if (best.event && this.dedupeMs > 0) {
      if (t - this.lastEventT < this.dedupeMs) return { progress: 1, phase: 'completa' };
      this.lastEventT = t;
    }
    return best;
  }
}
