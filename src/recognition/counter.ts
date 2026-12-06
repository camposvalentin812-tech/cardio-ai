import type { View } from '../types';
import type { Body } from '../vision/geometry';
import type { Calibration } from './calibration';
import type { Engine, Issue, RepEvent } from './engines';
import { RECOGNIZERS, requiredLandmarks } from './recognizers';

export interface CounterSettings { strictness: 'suave' | 'normal' | 'estricta'; soft: boolean; minVisibility: number }

export interface CounterFrame {
  status: 'ok' | 'paused' | 'uncalibrated';
  pauseKey?: string;
  progress: number;
  phase: string;
  event?: RepEvent;
  issues: Issue[];
  angles: Record<string, number>;
  correct: number;
  incorrect: number;
}

export const strictnessFactor = (s: CounterSettings) =>
  (s.strictness === 'suave' ? 0.8 : s.strictness === 'estricta' ? 1.15 : 1) * (s.soft ? 0.6 : 1);

/**
 * Contador de repeticiones: integra calibración, validación de visibilidad,
 * reglas del ejercicio y la máquina de estados. Si la detección no es confiable
 * el conteo se pausa automáticamente.
 */
export class RepCounter {
  correct = 0;
  incorrect = 0;
  private engine: Engine;
  private cal: Calibration | null = null;
  private badSince: number | null = null;
  private badKey = '';
  private paused = false;
  private lastProgress = 0;
  private holdFullUntil = 0;

  constructor(public exId: string, public view: View, public settings: CounterSettings) {
    const def = RECOGNIZERS[exId];
    if (!def) throw new Error(`Ejercicio sin reconocedor: ${exId}`);
    this.engine = def.engine(strictnessFactor(settings), view);
  }

  setCalibration(cal: Calibration) { this.cal = cal; this.engine.reset(); this.paused = false; }
  get calibration() { return this.cal; }

  /** Verifica la visibilidad de los puntos necesarios. */
  visible(b: Body): boolean {
    const mv = this.settings.minVisibility;
    for (const [a, c] of requiredLandmarks(this.exId)) {
      const va = b[a]?.v ?? 0, vc = b[c]?.v ?? 0;
      // de frente se exigen ambos lados; de costado alcanza con el lado cercano
      if (this.view === 'front' ? Math.min(va, vc) < mv : Math.max(va, vc) < mv) return false;
    }
    return true;
  }

  update(b: Body | null, t: number): CounterFrame {
    const base = { correct: this.correct, incorrect: this.incorrect, angles: {} as Record<string, number> };
    if (!this.cal) return { ...base, status: 'uncalibrated', progress: 0, phase: 'calibración', issues: [] };

    let badKey = '';
    let analysis: ReturnType<(typeof RECOGNIZERS)[string]['analyze']> | null = null;
    if (!b || !this.visible(b)) badKey = 'visibility';
    else {
      analysis = RECOGNIZERS[this.exId].analyze({ b, cal: this.cal, view: this.view });
      const p = analysis.issues.find((i) => i.severity === 'pause');
      if (p) badKey = p.key;
    }

    if (badKey) {
      if (this.badSince === null || this.badKey !== badKey) { this.badSince = t; this.badKey = badKey; }
      if (t - this.badSince > 400 && !this.paused) { this.paused = true; this.engine.reset(); }
      if (this.paused) return { ...base, angles: analysis?.angles ?? {}, status: 'paused', pauseKey: badKey, progress: 0, phase: 'pausa', issues: analysis?.issues ?? [] };
      // tolerancia breve: no avanza la máquina
      return { ...base, angles: analysis?.angles ?? {}, status: 'ok', progress: this.lastProgress, phase: 'verificando', issues: analysis?.issues ?? [] };
    }
    this.badSince = null;
    if (this.paused) { this.paused = false; this.engine.reset(); }

    const out = this.engine.update(analysis!, t);
    if (out.event) {
      if (out.event.valid) this.correct++;
      else this.incorrect++;
      this.holdFullUntil = out.event.valid ? t + 350 : 0;
    }
    // una repetición incorrecta nunca completa la barra
    const progress = out.event && !out.event.valid ? 0 : t < this.holdFullUntil ? 1 : out.progress;
    this.lastProgress = progress;
    return {
      status: 'ok', progress, phase: out.phase, event: out.event, issues: analysis!.issues,
      angles: analysis!.angles, correct: this.correct, incorrect: this.incorrect,
    };
  }
}
