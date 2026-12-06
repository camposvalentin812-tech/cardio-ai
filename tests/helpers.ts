import { EXERCISES, getExercise } from '../src/data/exercises';
import { calibrate } from '../src/recognition/calibration';
import { RepCounter } from '../src/recognition/counter';
import { SyntheticPerformer } from '../src/sim/synthetic';
import { SOFT_AMPLITUDE } from '../src/instructor/clips';
import { smoothBody } from '../src/vision/smoothing';
import type { Body } from '../src/vision/geometry';
import type { View } from '../src/types';

/** Ejecuta la animación del ejercicio `animId` frente al reconocedor de `recId`. */
export function runSim(recId: string, animId: string, view: View, cycles = 6, opts: { noise?: number; soft?: boolean; seated?: boolean; strict?: 'suave' | 'normal' | 'estricta'; fps?: number } = {}) {
  const fps = opts.fps ?? 30;
  const perf = new SyntheticPerformer(animId, view, { seated: opts.seated, amplitude: opts.soft ? SOFT_AMPLITUDE : 1 }, opts.noise ?? 1.2);
  const ex = getExercise(recId)!;
  const calFrames: Body[] = [];
  let prev: Body | null = null;
  for (let i = 0; i < 45; i++) { prev = smoothBody(prev, perf.restBody(), 0.55); calFrames.push(prev); }
  const { cal, reason } = calibrate(calFrames, view, ex.posture);
  if (!cal) return { correct: 0, incorrect: 0, expected: cycles * perf.repsPerCycle(), calFail: reason };
  const counter = new RepCounter(recId, view, { strictness: opts.strict ?? 'normal', soft: !!opts.soft, minVisibility: 0.5 });
  counter.setCalibration(cal);
  const dur = perf.cycleDur() * cycles;
  const reasons: Record<string, number> = {};
  let t0 = 10000;
  // 1 s quieto antes de empezar
  for (let t = 0; t < 1; t += 1 / fps) { prev = smoothBody(prev, perf.restBody(), 0.55); counter.update(prev, t0 + t * 1000); }
  t0 += 1000;
  for (let t = 0; t <= dur + 0.5; t += 1 / fps) {
    const b = t <= dur ? perf.bodyAt(t) : perf.restBody();
    prev = smoothBody(prev, b, 0.55);
    const f = counter.update(prev, t0 + t * 1000);
    if (f.event && !f.event.valid) for (const r of f.event.reasons) reasons[r] = (reasons[r] ?? 0) + 1;
  }
  return { correct: counter.correct, incorrect: counter.incorrect, expected: cycles * perf.repsPerCycle(), reasons, calFail: undefined as string | undefined };
}

export { EXERCISES };
