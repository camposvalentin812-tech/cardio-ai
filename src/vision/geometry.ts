/** Utilidades geométricas sobre landmarks de MediaPipe Pose (33 puntos). */

export interface Pt { x: number; y: number; z: number; v: number }
export type Body = Pt[]; // 33 puntos en unidades de píxel (x·W, y·H, z·W)

export const LM = {
  nose: 0, eyeL: 2, eyeR: 5, earL: 7, earR: 8,
  shoulderL: 11, shoulderR: 12, elbowL: 13, elbowR: 14, wristL: 15, wristR: 16,
  indexL: 19, indexR: 20,
  hipL: 23, hipR: 24, kneeL: 25, kneeR: 26, ankleL: 27, ankleR: 28,
  heelL: 29, heelR: 30, footL: 31, footR: 32,
} as const;

/** Conexiones del esqueleto (para dibujar). */
export const CONNECTIONS: [number, number][] = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [27, 29], [29, 31], [27, 31], [24, 26], [26, 28], [28, 30], [30, 32], [28, 32],
  [15, 19], [16, 20], [0, 7], [0, 8],
];

export const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2, v: Math.min(a.v, b.v) });
export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** Ángulo ABC en grados (en el plano de la imagen). */
export function angle(a: Pt, b: Pt, c: Pt): number {
  const v1x = a.x - b.x, v1y = a.y - b.y, v2x = c.x - b.x, v2y = c.y - b.y;
  const d = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y);
  if (d < 1e-6) return 180;
  return (Math.acos(Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / d))) * 180) / Math.PI;
}

/** Ángulo (grados) entre el segmento a→b y la vertical hacia abajo. */
export function angleFromDown(a: Pt, b: Pt): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  if (d < 1e-6) return 0;
  return (Math.acos(Math.max(-1, Math.min(1, dy / d))) * 180) / Math.PI;
}

/** Inclinación del tronco respecto de la vertical (grados, con signo según x). */
export function torsoLean(b: Body): number {
  const sh = mid(b[LM.shoulderL], b[LM.shoulderR]);
  const hp = mid(b[LM.hipL], b[LM.hipR]);
  return (Math.atan2(sh.x - hp.x, hp.y - sh.y) * 180) / Math.PI;
}

/** Inclinación de la línea de hombros (grados). */
export function shoulderTilt(b: Body): number {
  const l = b[LM.shoulderL], r = b[LM.shoulderR];
  return (Math.atan2(l.y - r.y, Math.abs(l.x - r.x) + 1e-6) * 180) / Math.PI;
}

export const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));

export function minVis(b: Body, idx: number[]): number {
  let m = 1;
  for (const i of idx) m = Math.min(m, b[i]?.v ?? 0);
  return m;
}

/** Caja contenedora (para selección de persona y tamaño). */
export function bbox(b: Body) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const i of [0, 11, 12, 23, 24, 25, 26, 27, 28, 15, 16]) {
    const p = b[i];
    if (!p || p.v < 0.3) continue;
    x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y);
  }
  if (!isFinite(x0)) return { x0: 0, y0: 0, x1: 0, y1: 0, cx: 0, cy: 0, area: 0 };
  return { x0, y0, x1, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, area: (x1 - x0) * (y1 - y0) };
}
