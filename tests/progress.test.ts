import { describe, expect, test } from 'vitest';
import { RiseReturnEngine } from '../src/recognition/engines';

const cfg = { channels: ['L', 'R'] as ('L' | 'R')[], up: 0.3, start: 0.13, rest: 0.07, minRepMs: 250, maxRepMs: 5000, requireAlternate: true, otherMax: 0.2 };

/** Simula repeticiones alternadas con una forma de onda configurable. */
function run(o: { peak: number; low: number; offset?: number; noise?: number; reps?: number }) {
  const e = new RiseReturnEngine(cfg);
  let ok = 0, bad = 0, maxProgress = 0, t = 0;
  const reps = o.reps ?? 8;
  for (let r = 0; r < reps; r++) {
    const side = r % 2 ? 'R' : 'L';
    for (let i = 0; i <= 30; i++, t += 33) { // 1 s por repetición
      const u = Math.sin((i / 30) * Math.PI);
      const v = o.low + (o.peak - o.low) * u + (o.offset ?? 0) + (Math.random() - 0.5) * (o.noise ?? 0);
      const out = e.update({ [side]: v, [side === 'L' ? 'R' : 'L']: (o.offset ?? 0) + o.low, issues: [] }, t);
      maxProgress = Math.max(maxProgress, out.progress);
      if (out.event) { if (out.event.valid) ok++; else bad++; }
    }
  }
  return { ok, bad, maxProgress };
}

test('se reajusta si cambiaste levemente de postura y te quedaste quieto', () => {
  const e = new RiseReturnEngine(cfg);
  let ok = 0, t = 0;
  for (let i = 0; i < 60; i++, t += 33) e.update({ L: 0.1, R: 0.1, issues: [] }, t); // 2 s quieto, 0,1 por encima de la calibración
  for (let r = 0; r < 6; r++) {
    const side = r % 2 ? 'R' : 'L';
    for (let i = 0; i <= 30; i++, t += 33) {
      const out = e.update({ [side]: 0.1 + 0.3 * Math.sin((i / 30) * Math.PI), [side === 'L' ? 'R' : 'L']: 0.1, issues: [] }, t);
      if (out.event?.valid) ok++;
    }
  }
  expect(ok).toBe(6);
});

describe('barra de progreso más tolerante, misma exigencia', () => {
  test('cuenta y llena la barra aunque no vuelvas exactamente a la posición inicial', () => {
    const r = run({ peak: 0.34, low: 0.1 }); // queda un 10 % arriba del reposo calibrado
    expect(r.ok).toBe(8);
    expect(r.maxProgress).toBe(1);
  });
  test('compensa un pequeño desvío respecto de la calibración', () => {
    const r = run({ peak: 0.3, low: 0, offset: 0.06, reps: 12 });
    expect(r.ok).toBeGreaterThanOrEqual(11);
  });
  test('tolera el temblor de los puntos cerca del objetivo', () => {
    const r = run({ peak: 0.29, low: 0, noise: 0.02 });
    expect(r.ok).toBeGreaterThanOrEqual(7);
  });
  test('sigue exigiendo la amplitud: un movimiento al 80 % no cuenta', () => {
    const r = run({ peak: 0.24, low: 0 });
    expect(r.ok).toBe(0);
    expect(r.maxProgress).toBeLessThan(0.7);
  });
});
