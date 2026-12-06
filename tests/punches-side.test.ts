import { describe, expect, test } from 'vitest';
import { applyPose, createRig, type Pose } from '../src/instructor/rig';
import { getClip } from '../src/instructor/clips';
import { projectRig } from '../src/sim/synthetic';
import { calibrate } from '../src/recognition/calibration';
import { RepCounter } from '../src/recognition/counter';
import { smoothBody } from '../src/vision/smoothing';
import { LM, type Body } from '../src/vision/geometry';

const GUARD = getClip('golpes-aire').start;
const punch = (s: 'L' | 'R', a: number): Pose => ({ [`shFlex${s}`]: 30 + 56 * a, [`elbowFlex${s}`]: 115 - 109 * a });
const ease = (u: number) => Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, u))));

/**
 * Simula artefactos reales de MediaPipe de costado: el brazo lejano (tapado por el torso)
 * tiene baja visibilidad y más ruido. `flip` = la persona mira hacia el otro lado.
 */
function run(opts: { flip: boolean; overlap: number; farNoise: number; collapse?: boolean; farShoulderDrop?: number }) {
  const rig = createRig();
  const rand = (() => { let x = 7; return () => ((x = (x * 16807) % 2147483647) / 2147483647); })();
  const farIdx: number[] = opts.flip ? [LM.shoulderL, LM.elbowL, LM.wristL] : [LM.shoulderR, LM.elbowR, LM.wristR];
  const nearIdx: number[] = opts.flip ? [LM.shoulderR, LM.elbowR, LM.wristR] : [LM.shoulderL, LM.elbowL, LM.wristL];
  const frame = (p: Pose, t: number): Body => {
    applyPose(rig, p);
    let b = projectRig(rig, { view: 'side', noise: 1.2, rng: rand });
    if (opts.flip) b = b.map((q) => ({ ...q, x: 640 - q.x, z: -q.z }));
    return b.map((q, i) => {
      if (!farIdx.includes(i)) return q;
      // brazo lejano: baja visibilidad, ruido extra y, si collapse, a ratos "pegado" al brazo cercano
      const near = b[nearIdx[farIdx.indexOf(i)]];
      const stuck = opts.collapse && Math.sin(t * 3.1) > 0.6;
      const drop = i === farIdx[0] ? (opts.farShoulderDrop ?? 0) : 0;
      return { x: (stuck ? near.x : q.x) + (rand() - 0.5) * opts.farNoise, y: (stuck ? near.y : q.y) + drop + (rand() - 0.5) * opts.farNoise, z: q.z, v: 0.35 };
    });
  };
  let prev: Body | null = null;
  const cal: Body[] = [];
  for (let i = 0; i < 50; i++) { prev = smoothBody(prev, frame(GUARD, 0)); cal.push(prev); }
  const c = calibrate(cal, 'side', 'seated');
  expect(c.reason).toBeUndefined();
  const counter = new RepCounter('golpes-aire', 'side', { strictness: 'normal', soft: false, minVisibility: 0.5 });
  counter.setCalibration(c.cal!);
  const period = 1.0; // un golpe por segundo, alternando
  const n = 12;
  for (let t = 0; t < n * period + 1; t += 1 / 30) {
    const k = Math.floor(t / period), u = (t - k * period) / period;
    const p: Pose = { ...GUARD };
    if (k < n) {
      const s = k % 2 ? 'R' : 'L';
      Object.assign(p, punch(s, ease(u * (1 + opts.overlap))));
      // el golpe siguiente arranca antes de que termine este (superposición)
      if (opts.overlap > 0 && k + 1 < n && u > 1 - opts.overlap) Object.assign(p, punch(s === 'L' ? 'R' : 'L', ease((u - (1 - opts.overlap)) * (1 + opts.overlap))));
    }
    prev = smoothBody(prev, frame(p, t));
    counter.update(prev, 1000 + t * 1000);
  }
  return counter;
}

describe('golpes al aire de costado: cuenta ambos brazos', () => {
  for (const flip of [false, true]) {
    test(`brazo lejano tapado (${flip ? 'mirando a la izquierda' : 'mirando a la derecha'})`, () => {
      const c = run({ flip, overlap: 0, farNoise: 8 });
      expect(c.correct).toBeGreaterThanOrEqual(11);
    });
    test(`golpes superpuestos (${flip ? 'izq.' : 'der.'})`, () => {
      const c = run({ flip, overlap: 0.3, farNoise: 6 });
      expect(c.correct).toBeGreaterThanOrEqual(10);
      expect(c.correct).toBeLessThanOrEqual(12);
    });
    test(`hombro lejano mal ubicado (${flip ? 'izq.' : 'der.'})`, () => {
      const c = run({ flip, overlap: 0, farNoise: 6, farShoulderDrop: 45 });
      expect(c.correct).toBeGreaterThanOrEqual(11);
    });
    test(`MediaPipe superpone a ratos ambos brazos (${flip ? 'izq.' : 'der.'}) sin contar de más`, () => {
      const c = run({ flip, overlap: 0, farNoise: 4, collapse: true });
      expect(c.correct).toBeLessThanOrEqual(12);
      expect(c.correct).toBeGreaterThanOrEqual(8);
    });
  }
});
