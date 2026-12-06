import { LM, dist, mid, type Body } from '../vision/geometry';
import type { View } from '../types';

/**
 * Calibración inicial: se promedian varios cuadros con la persona quieta en la
 * posición inicial del ejercicio. Todas las mediciones posteriores se normalizan
 * con estas referencias, de modo que el reconocimiento se adapta a distintas
 * alturas, proporciones y contexturas corporales.
 */
export interface Calibration {
  view: View;
  rest: Body; // cuerpo promedio en reposo
  S: number; // largo del torso (punto medio de hombros → punto medio de caderas), en px
  SW: number; // ancho de hombros en px (vista frontal)
  arm: number; // largo estimado del brazo (hombro→muñeca)
  facing: 1 | -1 | 0; // en vista lateral: hacia dónde mira la persona en la imagen
  seated: boolean;
  createdAt: number;
}

export interface CalibrationCheck { ok: boolean; reason?: string }

export function averageBodies(frames: Body[]): Body {
  const n = frames.length;
  const out: Body = [];
  for (let i = 0; i < 33; i++) {
    let x = 0, y = 0, z = 0, v = 0;
    for (const f of frames) { x += f[i].x; y += f[i].y; z += f[i].z; v += f[i].v; }
    out.push({ x: x / n, y: y / n, z: z / n, v: v / n });
  }
  return out;
}

export const torsoLen = (b: Body) => dist(mid(b[LM.shoulderL], b[LM.shoulderR]), mid(b[LM.hipL], b[LM.hipR]));

/** Sentado: las rodillas quedan cerca de la altura de la cadera en la imagen. */
export function isSeatedBody(b: Body, S: number): boolean {
  const dl = (b[LM.kneeL].y - b[LM.hipL].y) / S;
  const dr = (b[LM.kneeR].y - b[LM.hipR].y) / S;
  return Math.max(dl, dr) < 0.5;
}

export function checkStillness(frames: Body[]): CalibrationCheck {
  if (frames.length < 10) return { ok: false, reason: 'Pocos cuadros válidos. Mantenete visible.' };
  const S = torsoLen(frames[frames.length - 1]);
  const hx = frames.map((f) => (f[LM.hipL].x + f[LM.hipR].x) / 2);
  const hy = frames.map((f) => (f[LM.hipL].y + f[LM.hipR].y) / 2);
  const sd = (a: number[]) => { const m = a.reduce((s, v) => s + v, 0) / a.length; return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length); };
  if (sd(hx) > 0.06 * S || sd(hy) > 0.06 * S) return { ok: false, reason: 'Quedate quieto unos segundos para calibrar.' };
  return { ok: true };
}

export function calibrate(frames: Body[], view: View, expected: 'standing' | 'seated' | 'any'): { cal?: Calibration; reason?: string } {
  const still = checkStillness(frames);
  if (!still.ok) return { reason: still.reason };
  const rest = averageBodies(frames);
  const S = torsoLen(rest);
  if (S < 20) return { reason: 'Estás muy lejos de la cámara. Acercate un poco.' };
  const SW = dist(rest[LM.shoulderL], rest[LM.shoulderR]);
  const ratio = SW / S;
  if (view === 'front' && ratio < 0.4) return { reason: 'Ponete de frente a la cámara.' };
  if (view === 'side' && ratio > 0.45) return { reason: 'Ponete de costado a la cámara.' };
  const seated = isSeatedBody(rest, S);
  if (expected === 'seated' && !seated) return { reason: 'Este ejercicio se realiza sentado. Sentate en una silla firme.' };
  if (expected === 'standing' && seated) return { reason: 'Este ejercicio se realiza de pie.' };
  let facing: 1 | -1 | 0 = 0;
  if (view === 'side') {
    const ear = mid(rest[LM.earL], rest[LM.earR]);
    facing = rest[LM.nose].x >= ear.x ? 1 : -1;
  }
  return { cal: { view, rest, S, SW: view === 'front' ? SW : S * 0.7, arm: S * 1.02, facing, seated, createdAt: Date.now() } };
}
