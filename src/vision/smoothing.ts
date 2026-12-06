import type { Body } from './geometry';

/** Suavizado exponencial de landmarks (reduce el temblor sin agregar mucha latencia). */
export function smoothBody(prev: Body | null, next: Body, alpha = 0.55): Body {
  if (!prev) return next.map((p) => ({ ...p }));
  return next.map((p, i) => {
    const q = prev[i];
    // si el salto es enorme (cambio de persona o error) no se suaviza
    const jump = Math.hypot(p.x - q.x, p.y - q.y);
    const a = jump > 120 ? 1 : alpha;
    return { x: q.x + (p.x - q.x) * a, y: q.y + (p.y - q.y) * a, z: q.z + (p.z - q.z) * a, v: q.v + (p.v - q.v) * 0.5 };
  });
}
