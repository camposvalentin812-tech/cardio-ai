import { describe, expect, test } from 'vitest';
import { runSim, EXERCISES } from './helpers';
import { applyPose, createRig, lerpPose, type Pose } from '../src/instructor/rig';
import { startPose, STAND, SEAT } from '../src/instructor/clips';
import { projectRig } from '../src/sim/synthetic';
import { calibrate } from '../src/recognition/calibration';
import { RepCounter } from '../src/recognition/counter';
import { smoothBody } from '../src/vision/smoothing';
import type { Body } from '../src/vision/geometry';

// Pares donde un ejercicio es una versión más amplia del otro: contar es correcto.
const SUPERSET = new Set(['marcha-lugar<elevacion-rodillas', 'marcha-sentado<rodillas-sentado']);

describe('cada reconocedor cuenta la demostración de su propio ejercicio', () => {
  for (const ex of EXERCISES) for (const view of ex.views) {
    test(`${ex.name} (${view})`, () => {
      const r = runSim(ex.id, ex.id, view, 6, { noise: 1.5 });
      expect(r.calFail).toBeUndefined();
      expect(r.correct).toBeGreaterThanOrEqual(r.expected - 1);
      expect(r.correct).toBeLessThanOrEqual(r.expected);
      expect(r.incorrect).toBeLessThanOrEqual(1);
    });
    test(`${ex.name} (${view}) — versión suave`, () => {
      const r = runSim(ex.id, ex.id, view, 6, { noise: 1.5, soft: true });
      expect(r.correct).toBeGreaterThanOrEqual(r.expected - 1);
    });
  }
});

describe('no confunde ejercicios distintos', () => {
  for (const rec of EXERCISES) for (const view of rec.views) {
    test(`${rec.name} (${view}) ignora otros ejercicios`, () => {
      for (const anim of EXERCISES) {
        if (anim.id === rec.id || SUPERSET.has(`${rec.id}<${anim.id}`)) continue;
        const r = runSim(rec.id, anim.id, view, 6, { noise: 1.5 });
        expect(r.correct, `${anim.id} contado como ${rec.id}`).toBeLessThanOrEqual(1);
      }
    });
  }
});

/** Ejecuta movimientos ajenos (acomodarse el pelo, saludar, girar, balancearse). */
function distractor(recId: string, view: 'front' | 'side', moves: (t: number, base: Pose) => Pose, seconds = 8) {
  const ex = EXERCISES.find((e) => e.id === recId)!;
  const base = startPose(recId);
  const rig = createRig();
  let prev: Body | null = null;
  const frames: Body[] = [];
  for (let i = 0; i < 45; i++) { applyPose(rig, base); prev = smoothBody(prev, projectRig(rig, { view, noise: 1.5 })); frames.push(prev); }
  const { cal } = calibrate(frames, view, ex.posture);
  if (!cal) return 0;
  const counter = new RepCounter(recId, view, { strictness: 'normal', soft: false, minVisibility: 0.5 });
  counter.setCalibration(cal);
  for (let t = 0; t < seconds; t += 1 / 30) {
    applyPose(rig, moves(t, base));
    prev = smoothBody(prev, projectRig(rig, { view, noise: 1.5 }));
    counter.update(prev, 5000 + t * 1000);
  }
  return counter.correct;
}

const wave = (t: number) => 0.5 - 0.5 * Math.cos(t * Math.PI * 2 / 2.4);
const DISTRACTORS: Record<string, (t: number, b: Pose) => Pose> = {
  'acomodarse el pelo': (t, b) => lerpPose(b, { ...b, shFlexR: 150, shAbdR: 30, elbowFlexR: 130 }, wave(t)),
  'saludar con la mano': (t, b) => ({ ...b, shAbdL: 150, elbowFlexL: 30 + 40 * Math.sin(t * 8) }),
  'girar el cuerpo': (t, b) => ({ ...b, pelvisRotY: 40 * Math.sin(t * 1.5), spineTwist: 15 * Math.sin(t * 1.5) }),
  'balanceo leve': (t, b) => ({ ...b, pelvisX: 0.03 * Math.sin(t * 2), spineSide: 3 * Math.sin(t * 2) }),
  'rascarse la pierna': (t, b) => lerpPose(b, { ...b, spineFlex: 35, shFlexL: 40, elbowFlexL: 20 }, wave(t)),
};

describe('filtra movimientos involuntarios o ajenos', () => {
  for (const ex of EXERCISES) for (const [name, fn] of Object.entries(DISTRACTORS)) {
    test(`${ex.name}: ${name}`, () => {
      expect(distractor(ex.id, ex.recommendedView, fn)).toBeLessThanOrEqual(1);
    });
  }
});

test('pausa el conteo cuando se pierde la visibilidad', () => {
  const view = 'front';
  const rig = createRig();
  let prev: Body | null = null;
  const frames: Body[] = [];
  for (let i = 0; i < 45; i++) { applyPose(rig, STAND); prev = smoothBody(prev, projectRig(rig, { view, noise: 1 })); frames.push(prev); }
  const { cal } = calibrate(frames, view, 'standing');
  const counter = new RepCounter('marcha-lugar', view, { strictness: 'normal', soft: false, minVisibility: 0.5 });
  counter.setCalibration(cal!);
  let paused = false;
  for (let t = 0; t < 4; t += 1 / 30) {
    applyPose(rig, { ...STAND, hipFlexR: 60 * wave(t * 2), kneeFlexR: 60 * wave(t * 2) });
    const b = projectRig(rig, { view, noise: 1 }).map((p, i) => (i >= 25 ? { ...p, v: 0.1 } : p)); // piernas ocultas
    const f = counter.update(b, t * 1000);
    if (f.status === 'paused') paused = true;
  }
  expect(paused).toBe(true);
  expect(counter.correct).toBe(0);
});

test('la calibración rechaza la postura equivocada', () => {
  const rig = createRig();
  applyPose(rig, SEAT);
  const frames = Array.from({ length: 30 }, () => projectRig(rig, { view: 'front', noise: 0.5 }));
  expect(calibrate(frames, 'front', 'standing').cal).toBeUndefined();
  expect(calibrate(frames, 'front', 'seated').cal).toBeDefined();
  expect(calibrate(frames, 'side', 'seated').cal).toBeUndefined(); // está de frente, no de costado
});

test('se adapta a otra escala corporal (persona más lejos/cerca)', () => {
  for (const pxPerM of [150, 320]) {
    const rig = createRig();
    let prev: Body | null = null;
    const frames: Body[] = [];
    for (let i = 0; i < 45; i++) { applyPose(rig, STAND); prev = smoothBody(prev, projectRig(rig, { view: 'front', noise: 1, pxPerM })); frames.push(prev); }
    const { cal } = calibrate(frames, 'front', 'standing');
    const counter = new RepCounter('marcha-lugar', 'front', { strictness: 'normal', soft: false, minVisibility: 0.5 });
    counter.setCalibration(cal!);
    for (let t = 0; t < 6; t += 1 / 30) {
      const ph = (t % 2) / 2;
      const up = Math.abs(Math.sin(ph * Math.PI * 2));
      const side = ph < 0.5 ? 'R' : 'L';
      applyPose(rig, { ...STAND, [`hipFlex${side}`]: 55 * up, [`kneeFlex${side}`]: 60 * up });
      prev = smoothBody(prev, projectRig(rig, { view: 'front', noise: 1, pxPerM }));
      counter.update(prev, t * 1000);
    }
    expect(counter.correct).toBeGreaterThanOrEqual(5);
  }
});
