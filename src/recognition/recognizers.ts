import { LM, angle, angleFromDown, clamp, mid, torsoLean, type Body } from '../vision/geometry';
import type { View } from '../types';
import type { Calibration } from './calibration';
import { isSeatedBody, torsoLen } from './calibration';
import {
  CircleEngine, MultiEngine, OscillationEngine, RiseReturnEngine, TwoPhaseEngine,
  type Engine, type EngineInput, type Issue,
} from './engines';

/**
 * Reconocimiento específico por ejercicio.
 * Cada definición indica: qué señal se mide (según vista frontal o lateral),
 * qué máquina de estados la interpreta, qué reglas invalidan una repetición
 * y qué mensajes da el profesor digital para cada error.
 */

export interface Ctx { b: Body; cal: Calibration; view: View }
export interface Analysis extends EngineInput { angles: Record<string, number> }

export interface RecognizerDef {
  /** k: factor de exigencia (suave < 1 < estricta) */
  engine: (k: number, view: View) => Engine;
  analyze: (c: Ctx) => Analysis;
  /** grupos de landmarks necesarios */
  needs: ('arms' | 'legs' | 'feet' | 'head')[];
  messages: Record<string, string>;
  praise: string[];
}

type S2 = 'L' | 'R';
const SIDES: S2[] = ['L', 'R'];
const I = (name: 'shoulder' | 'elbow' | 'wrist' | 'hip' | 'knee' | 'ankle' | 'heel' | 'foot' | 'ear', s: S2) => LM[`${name}${s}` as keyof typeof LM] as number;
const outSign = (s: S2) => (s === 'L' ? 1 : -1); // vista frontal, imagen sin espejar

// ───────── Mensajes comunes ─────────
export const COMMON_MESSAGES: Record<string, string> = {
  amplitude: 'Intentá hacer el movimiento un poco más amplio.',
  both: 'Mové un lado por vez.',
  alternate: 'Alterná los lados: ahora el otro.',
  tooFast: 'Hacé el movimiento de manera más controlada.',
  timeout: 'Completá el movimiento y volvé a la posición inicial.',
  lean: 'Mantené el torso erguido.',
  leanBack: 'No te inclines hacia atrás.',
  sideLean: 'Mantené el tronco recto, sin inclinarte al costado.',
  shoulders: 'Mantené los hombros relajados, lejos de las orejas.',
  symmetry: 'Mové ambos lados a la misma altura.',
  turnedFront: 'Ponete de frente a la cámara.',
  turnedSide: 'Ponete de costado a la cámara.',
  twist: 'Mantené el cuerpo de frente, sin girar el tronco.',
  notSeated: 'Este ejercicio se hace sentado. Sentate en la silla.',
  notStanding: 'Este ejercicio se hace de pie.',
  distance: 'Cambió tu distancia a la cámara. Volvé a tu lugar o recalibrá.',
};

// ───────── Funciones de medición ─────────
const lean = (c: Ctx) => {
  // inclinación hacia adelante (+) en vista lateral, en grados respecto de la calibración
  const d = torsoLean(c.b) - torsoLean(c.cal.rest);
  return c.view === 'side' ? d * c.cal.facing : d;
};
/** distancia vertical (positiva hacia abajo) de a respecto de b, normalizada */
const dy = (b: Body, a: number, ref: number, S: number) => (b[a].y - b[ref].y) / S;

/** Elevación de rodilla de pie: 0 en reposo, 1 con el muslo horizontal. */
function kneeLift(c: Ctx, s: S2) {
  const rest = dy(c.cal.rest, I('knee', s), I('hip', s), c.cal.S);
  const now = dy(c.b, I('knee', s), I('hip', s), c.cal.S);
  return rest > 0.2 ? 1 - now / rest : 0;
}
/** Elevación del tobillo respecto de la cadera (sentado): fracción de la pierna. */
function ankleRise(c: Ctx, s: S2) {
  const rest = dy(c.cal.rest, I('ankle', s), I('hip', s), c.cal.S);
  const now = dy(c.b, I('ankle', s), I('hip', s), c.cal.S);
  return rest > 0.2 ? 1 - now / rest : 0;
}
const kneeRiseS = (c: Ctx, s: S2) => dy(c.cal.rest, I('knee', s), I('hip', s), c.cal.S) - dy(c.b, I('knee', s), I('hip', s), c.cal.S);
const ankleRiseS = (c: Ctx, s: S2) => dy(c.cal.rest, I('ankle', s), I('hip', s), c.cal.S) - dy(c.b, I('ankle', s), I('hip', s), c.cal.S);

/** Desplazamiento hacia adelante de un punto respecto de otro (normalizado por S). */
function forward(c: Ctx, b: Body, i: number, ref: { x: number; z: number }) {
  if (c.view === 'side') return (c.cal.facing * (b[i].x - ref.x)) / c.cal.S;
  return -(b[i].z - ref.z) / c.cal.S; // profundidad estimada por MediaPipe
}
const hipC = (b: Body) => mid(b[LM.hipL], b[LM.hipR]);
/** Elevación de la muñeca: -1 brazo colgando, 0 a la altura del hombro, +1 por encima. */
const wristElev = (c: Ctx, b: Body, s: S2) => (b[I('shoulder', s)].y - b[I('wrist', s)].y) / c.cal.arm;
/** Separación lateral de la muñeca respecto del hombro (vista frontal). */
const wristOut = (c: Ctx, b: Body, s: S2) => (outSign(s) * (b[I('wrist', s)].x - b[I('shoulder', s)].x)) / c.cal.arm;
const ankleOut = (c: Ctx, b: Body, s: S2) => (outSign(s) * (b[I('ankle', s)].x - b[I('hip', s)].x)) / c.cal.SW;
/** Diferencia vertical punta del pie – tobillo (positiva si la punta está más baja). */
const toeDrop = (c: Ctx, b: Body, s: S2) => (b[I('foot', s)].y - b[I('ankle', s)].y) / c.cal.S;
const earShoulder = (c: Ctx, b: Body, s: S2) => (b[I('shoulder', s)].y - b[I('ear', s)].y) / c.cal.S;

const legsVisible = (b: Body) => Math.min(b[LM.kneeL].v, b[LM.kneeR].v, b[LM.ankleL].v, b[LM.ankleR].v) > 0.5;
/** Detecta desplazamientos de piernas (pasos o elevaciones) respecto de la calibración. */
function legsMoving(c: Ctx) {
  const h = hipC(c.b), hr = hipC(c.cal.rest);
  for (const s of SIDES) {
    if (kneeLift(c, s) > 0.2) return true;
    const fw = forward(c, c.b, I('ankle', s), h) - forward(c, c.cal.rest, I('ankle', s), hr);
    if (Math.abs(fw) > 0.25) return true;
  }
  return false;
}

/** Reglas comunes: orientación, postura, distancia, inclinación del tronco. */
function common(c: Ctx, posture: 'standing' | 'seated' | 'any', o: { leanTip?: number; leanInvalid?: number; leanBack?: number; shrug?: boolean } = {}): Issue[] {
  const out: Issue[] = [];
  const S = torsoLen(c.b);
  const ratio = Math.hypot(c.b[LM.shoulderL].x - c.b[LM.shoulderR].x, c.b[LM.shoulderL].y - c.b[LM.shoulderR].y) / S;
  if (c.view === 'front' && ratio < 0.35) out.push({ key: 'turnedFront', severity: 'pause' });
  else if (c.view === 'front' && posture !== 'any' && ratio < (c.cal.SW / c.cal.S) * 0.82) out.push({ key: 'twist', severity: 'invalid' });
  if (c.view === 'side' && ratio > 0.55) out.push({ key: 'turnedSide', severity: 'pause' });
  const sr = S / c.cal.S;
  if (sr < 0.65 || sr > 1.5) out.push({ key: 'distance', severity: 'pause' });
  if (posture === 'seated' && !isSeatedBody(c.b, c.cal.S)) out.push({ key: 'notSeated', severity: 'pause' });
  if (posture === 'standing' && isSeatedBody(c.b, c.cal.S)) out.push({ key: 'notStanding', severity: 'pause' });
  const l = lean(c);
  if (c.view === 'side') {
    if (o.leanInvalid && l > o.leanInvalid) out.push({ key: 'lean', severity: 'invalid' });
    else if (o.leanTip && l > o.leanTip) out.push({ key: 'lean', severity: 'tip' });
    if (o.leanBack && l < -o.leanBack) out.push({ key: 'leanBack', severity: 'tip' });
  } else if (Math.abs(l) > 15) out.push({ key: 'sideLean', severity: 'tip' });
  if (o.shrug && c.view === 'front') {
    const e = (earShoulder(c, c.b, 'L') + earShoulder(c, c.b, 'R')) / 2 - (earShoulder(c, c.cal.rest, 'L') + earShoulder(c, c.cal.rest, 'R')) / 2;
    if (e < -0.07) out.push({ key: 'shoulders', severity: 'tip' });
  }
  return out;
}

const legAngles = (b: Body) => ({
  'Rodilla izq.': angle(b[LM.hipL], b[LM.kneeL], b[LM.ankleL]),
  'Rodilla der.': angle(b[LM.hipR], b[LM.kneeR], b[LM.ankleR]),
  'Cadera izq.': angle(b[LM.shoulderL], b[LM.hipL], b[LM.kneeL]),
  'Cadera der.': angle(b[LM.shoulderR], b[LM.hipR], b[LM.kneeR]),
});
const armAngles = (b: Body) => ({
  'Hombro izq.': angleFromDown(b[LM.shoulderL], b[LM.elbowL]),
  'Hombro der.': angleFromDown(b[LM.shoulderR], b[LM.elbowR]),
  'Codo izq.': angle(b[LM.shoulderL], b[LM.elbowL], b[LM.wristL]),
  'Codo der.': angle(b[LM.shoulderR], b[LM.elbowR], b[LM.wristR]),
});
const rr = (up: number, start: number, rest: number, extra: Partial<ConstructorParameters<typeof RiseReturnEngine>[0]> = {}) =>
  (k: number) => new RiseReturnEngine({ channels: ['L', 'R'], up: up * k, start: start * Math.min(1, k), rest, minRepMs: 250, maxRepMs: 5000, requireAlternate: true, ...extra });

// ───────── Definiciones por ejercicio ─────────
export const RECOGNIZERS: Record<string, RecognizerDef> = {
  'marcha-lugar': {
    needs: ['legs'],
    engine: rr(0.28, 0.13, 0.07, { otherMax: 0.2 }),
    analyze: (c) => {
      const issues = common(c, 'standing', { leanTip: 12, leanInvalid: 28, leanBack: 10 });
      const drift = Math.abs(hipC(c.b).x - hipC(c.cal.rest).x) / c.cal.S;
      if (drift > 0.7) issues.push({ key: 'drift', severity: 'tip' });
      return { L: kneeLift(c, 'L'), R: kneeLift(c, 'R'), issues, angles: legAngles(c.b) };
    },
    messages: {
      amplitude: 'Intentá levantar un poco más la rodilla.',
      both: 'Levantá una pierna por vez, sin saltar.',
      alternate: 'Alterná las piernas: ahora la otra rodilla.',
      drift: 'Marchá en el lugar, sin desplazarte.',
      leanBack: 'No te inclines hacia atrás al subir la rodilla.',
    },
    praise: ['Muy bien, buen ritmo.', 'Excelente, mantené esa postura.', 'Muy bien, rodillas arriba.'],
  },

  'pasos-laterales': {
    needs: ['legs'],
    engine: (k) => new OscillationEngine({ amp: 0.2 * k, crossingsPerRep: 1, centerAlpha: 0.015, minRepMs: 350, maxRepMs: 5000 }),
    analyze: (c) => {
      const issues = common(c, 'standing');
      const v = (hipC(c.b).x - hipC(c.cal.rest).x) / c.cal.SW;
      const kl = Math.max(kneeLift(c, 'L'), kneeLift(c, 'R'));
      if (kl > 0.45) issues.push({ key: 'kneeHigh', severity: 'invalid' });
      return { v, issues, angles: legAngles(c.b) };
    },
    messages: {
      amplitude: 'Hacé el paso un poco más amplio.',
      kneeHigh: 'No hace falta levantar la rodilla: deslizá el paso hacia el costado.',
    },
    praise: ['Muy bien, buen paso lateral.', 'Excelente ritmo, seguí así.'],
  },

  'elevacion-talones': {
    needs: ['legs', 'feet', 'head'],
    engine: (k) => new RiseReturnEngine({ channels: ['v'], up: 0.55 * k, start: 0.25, rest: 0.14, minRepMs: 600, maxRepMs: 7000 }),
    analyze: (c) => {
      const issues = common(c, 'standing', { leanTip: 12, leanInvalid: 25 });
      const a = SIDES.map((s) => (toeDrop(c, c.b, s) - toeDrop(c, c.cal.rest, s)) / 0.12);
      const footY = (b: Body) => (b[LM.footL].y + b[LM.footR].y) / 2;
      const rise = ((footY(c.b) - c.b[LM.nose].y) - (footY(c.cal.rest) - c.cal.rest[LM.nose].y)) / c.cal.S / 0.1;
      const v = 0.5 * ((a[0] + a[1]) / 2) + 0.5 * rise;
      const ang = legAngles(c.b);
      if (c.view === 'side' && Math.min(ang['Rodilla izq.'], ang['Rodilla der.']) < 150) issues.push({ key: 'kneesBent', severity: 'invalid' });
      if (Math.abs(a[0] - a[1]) > 0.7) issues.push({ key: 'oneFoot', severity: 'invalid' });
      return { v, issues, angles: ang };
    },
    messages: {
      amplitude: 'Intentá subir un poco más sobre la punta de los pies.',
      kneesBent: 'Mantené las rodillas extendidas al subir.',
      oneFoot: 'Elevá ambos talones a la vez.',
      tooFast: 'Subí y bajá más despacio, con control.',
    },
    praise: ['Muy bien, subida controlada.', 'Excelente equilibrio.'],
  },

  'elevacion-rodillas': {
    needs: ['legs'],
    engine: rr(0.62, 0.2, 0.08, { otherMax: 0.22 }),
    analyze: (c) => ({ L: kneeLift(c, 'L'), R: kneeLift(c, 'R'), issues: common(c, 'standing', { leanTip: 12, leanInvalid: 28, leanBack: 10 }), angles: legAngles(c.b) }),
    messages: {
      amplitude: 'Intentá llevar la rodilla más cerca de la altura de la cadera.',
      both: 'Una rodilla por vez, sin saltar.',
      alternate: 'Alterná: ahora la otra rodilla.',
      lean: 'No encorves la espalda para acercar la rodilla.',
    },
    praise: ['¡Muy bien, rodilla arriba!', 'Excelente, torso estable.'],
  },

  'toques-atras': {
    needs: ['legs', 'feet'],
    engine: rr(0.35, 0.18, 0.08, { otherMax: 0.3, incompleteFrac: 0.7 }),
    analyze: (c) => {
      const issues = common(c, 'standing', { leanTip: 15, leanInvalid: 30 });
      const h = hipC(c.b), hr = hipC(c.cal.rest);
      const back = (s: S2) => -forward(c, c.b, I('ankle', s), h) + forward(c, c.cal.rest, I('ankle', s), hr);
      for (const s of SIDES) if (kneeLift(c, s) > 0.3) issues.push({ key: 'kneeForward', severity: 'invalid' });
      return { L: back('L'), R: back('R'), issues, angles: legAngles(c.b) };
    },
    messages: {
      amplitude: 'Llevá el pie un poco más atrás.',
      kneeForward: 'El pie va hacia atrás, no levantes la rodilla al frente.',
      lean: 'No inclines tanto el torso hacia adelante.',
    },
    praise: ['Muy bien, buen toque atrás.', 'Excelente, cadera estable.'],
  },

  'balanceo-brazos': {
    needs: ['arms'],
    engine: rr(0.6, 0.22, 0.1, { otherMax: 0.35 }),
    analyze: (c) => {
      const issues = common(c, 'standing', { shrug: true });
      const f = (s: S2) => forward(c, c.b, I('wrist', s), c.b[I('shoulder', s)]) - forward(c, c.cal.rest, I('wrist', s), c.cal.rest[I('shoulder', s)]);
      for (const s of SIDES) if (wristElev(c, c.b, s) > 0.25) issues.push({ key: 'tooHigh', severity: 'invalid' });
      if (legsVisible(c.b) && legsMoving(c)) issues.push({ key: 'legsMove', severity: 'invalid' });
      return { L: f('L') / 0.9, R: f('R') / 0.9, issues, angles: armAngles(c.b) };
    },
    messages: {
      amplitude: 'Balanceá el brazo un poco más hacia adelante.',
      tooHigh: 'No hace falta subir el brazo por encima del hombro.',
      alternate: 'Alterná los brazos, como al caminar.',
      both: 'Un brazo adelante y el otro atrás.',
      legsMove: 'En este ejercicio las piernas quedan quietas: solo se mueven los brazos.',
    },
    praise: ['Muy bien, balanceo fluido.', 'Excelente, hombros relajados.'],
  },

  'toques-laterales': {
    needs: ['legs'],
    engine: rr(0.4, 0.16, 0.08, { otherMax: 0.25 }),
    analyze: (c) => {
      const issues = common(c, 'standing');
      if (Math.abs(hipC(c.b).x - hipC(c.cal.rest).x) / c.cal.SW > 0.3) issues.push({ key: 'hipShift', severity: 'invalid' });
      const o = (s: S2) => ankleOut(c, c.b, s) - ankleOut(c, c.cal.rest, s);
      return { L: o('L'), R: o('R'), issues, angles: legAngles(c.b) };
    },
    messages: {
      amplitude: 'Extendé el pie un poco más hacia el costado.',
      hipShift: 'No desplaces toda la cadera: solo se mueve la pierna.',
      both: 'Un pie por vez.',
    },
    praise: ['Muy bien, buen toque lateral.', 'Excelente, cadera estable.'],
  },

  'pasos-adelante-atras': {
    needs: ['legs', 'feet'],
    engine: rr(0.4, 0.16, 0.08, { otherMax: 0.25 }),
    analyze: (c) => {
      const issues = common(c, 'standing', { leanTip: 15, leanInvalid: 30 });
      const h = hipC(c.b), hr = hipC(c.cal.rest);
      const fw = (s: S2) => forward(c, c.b, I('ankle', s), h) - forward(c, c.cal.rest, I('ankle', s), hr);
      for (const s of SIDES) if (kneeLift(c, s) > 0.3) issues.push({ key: 'kneeHigh', severity: 'invalid' });
      return { L: fw('L'), R: fw('R'), issues, angles: legAngles(c.b) };
    },
    messages: {
      kneeHigh: 'Da el paso apoyando el pie adelante; no hace falta levantar la rodilla.',
      amplitude: 'Da un paso un poco más largo hacia adelante.',
      lean: 'Mantené el torso erguido y la mirada al frente.',
    },
    praise: ['Muy bien, paso controlado.', 'Excelente, seguí así.'],
  },

  'marcha-sentado': {
    needs: ['legs'],
    engine: rr(0.2, 0.09, 0.05, { otherMax: 0.15 }),
    analyze: (c) => {
      const issues = common(c, 'seated', { leanTip: 15, leanBack: 15 });
      for (const s of SIDES) {
        const a = ankleRiseS(c, s);
        if (a > 0.12 && kneeRiseS(c, s) < 0.4 * a) issues.push({ key: 'extension', severity: 'invalid' });
      }
      return { L: ankleRise(c, 'L'), R: ankleRise(c, 'R'), issues, angles: legAngles(c.b) };
    },
    messages: {
      amplitude: 'Intentá elevar un poco más el pie.',
      extension: 'Elevá la rodilla, no solo estires la pierna.',
      both: 'Un pie por vez.',
      alternate: 'Alterná los pies.',
      leanBack: 'No te recuestes: espalda erguida.',
    },
    praise: ['Muy bien, buen ritmo.', 'Excelente, espalda erguida.'],
  },

  'rodillas-sentado': {
    needs: ['legs'],
    engine: rr(0.5, 0.14, 0.06, { otherMax: 0.2, minRepMs: 400 }),
    analyze: (c) => {
      const issues = common(c, 'seated', { leanTip: 15, leanInvalid: 28, leanBack: 15 });
      for (const s of SIDES) {
        const a = ankleRiseS(c, s);
        if (a > 0.12 && kneeRiseS(c, s) < 0.4 * a) issues.push({ key: 'extension', severity: 'invalid' });
      }
      return { L: ankleRise(c, 'L'), R: ankleRise(c, 'R'), issues, angles: legAngles(c.b) };
    },
    messages: {
      amplitude: 'Intentá subir un poco más la rodilla, siempre sin dolor.',
      extension: 'Subí la rodilla hacia el pecho, no estires la pierna.',
      lean: 'No encorves la espalda hacia la rodilla.',
    },
    praise: ['Muy bien, rodilla arriba.', 'Excelente control.'],
  },

  'puntas-talones': {
    needs: ['legs', 'feet'],
    engine: (k) => new TwoPhaseEngine({ T: 0.06 * k, rest: 0.03, minRepMs: 500, maxRepMs: 6000 }),
    analyze: (c) => {
      const issues = common(c, 'seated', { leanBack: 15 });
      const d = SIDES.map((s) => toeDrop(c, c.b, s) - toeDrop(c, c.cal.rest, s));
      for (const s of SIDES) if (Math.abs(kneeRiseS(c, s)) > 0.15) issues.push({ key: 'legMove', severity: 'invalid' });
      const big = Math.max(Math.abs(d[0]), Math.abs(d[1]));
      if (big > 0.05 && Math.min(Math.abs(d[0]), Math.abs(d[1])) < big * 0.3) issues.push({ key: 'oneFoot', severity: 'invalid' });
      return { v: (d[0] + d[1]) / 2, issues, angles: legAngles(c.b) };
    },
    messages: {
      amplitude: 'Hacé el movimiento del tobillo un poco más amplio.',
      legMove: 'Mové solo los tobillos; la pierna queda quieta.',
      oneFoot: 'Mové ambos pies a la vez.',
      tooFast: 'Más despacio: puntas arriba, luego talones.',
    },
    praise: ['Muy bien, tobillos activos.', 'Excelente ritmo.'],
  },

  'golpes-aire': {
    needs: ['arms'],
    // De frente se ven ambos brazos: se exige alternar. De costado el brazo lejano queda
    // parcialmente tapado, así que cada brazo se cuenta con su propio motor.
    engine: (k, view) => view === 'side'
      ? new MultiEngine([
        new RiseReturnEngine({ channels: ['L'], up: 0.62 * k, start: 0.25 * Math.min(1, k), rest: 0.12, minRepMs: 200, maxRepMs: 5000 }),
        new RiseReturnEngine({ channels: ['R'], up: 0.62 * k, start: 0.25 * Math.min(1, k), rest: 0.12, minRepMs: 200, maxRepMs: 5000 }),
      ], 250)
      : rr(0.62, 0.25, 0.12, { otherMax: 0.45, minRepMs: 200 })(k),
    analyze: (c) => {
      const issues = common(c, 'seated', { shrug: true, leanBack: 15 });
      // de costado los hombros se superponen: se usa el punto medio, más estable que el hombro tapado
      const ref = (b: Body, s: S2) => (c.view === 'side' ? mid(b[LM.shoulderL], b[LM.shoulderR]) : b[I('shoulder', s)]);
      const f = (s: S2) => (forward(c, c.b, I('wrist', s), ref(c.b, s)) - forward(c, c.cal.rest, I('wrist', s), ref(c.cal.rest, s))) / 0.4;
      const L = f('L'), R = f('R');
      for (const s of SIDES) {
        const sig = s === 'L' ? L : R;
        const h = (ref(c.b, s).y - c.b[I('wrist', s)].y) / c.cal.arm;
        if (sig > 0.5 && Math.abs(h) > 0.45) issues.push({ key: 'height', severity: 'invalid' });
      }
      return { L, R, issues, angles: armAngles(c.b) };
    },
    messages: {
      amplitude: 'Extendé un poco más el brazo hacia adelante.',
      height: 'Golpeá a la altura de los hombros.',
      both: 'Un brazo por vez: uno sale mientras el otro vuelve.',
    },
    praise: ['¡Muy bien, buen golpe!', 'Excelente, hombros bajos.'],
  },

  'brazos-laterales': {
    needs: ['arms'],
    engine: (k) => new RiseReturnEngine({ channels: ['v'], up: 0.8 * k, start: 0.3, rest: 0.15, minRepMs: 700, maxRepMs: 8000 }),
    analyze: (c) => {
      const issues = common(c, 'seated', { shrug: true });
      const o = SIDES.map((s) => clamp((wristOut(c, c.b, s) - wristOut(c, c.cal.rest, s)) / (0.9 - wristOut(c, c.cal.rest, s)), -1, 2));
      if (Math.abs(o[0] - o[1]) > 0.35) issues.push({ key: 'symmetry', severity: 'invalid' });
      for (const s of SIDES) if (wristElev(c, c.b, s) > 0.45) issues.push({ key: 'tooHigh', severity: 'tip' });
      return { v: (o[0] + o[1]) / 2, issues, angles: armAngles(c.b) };
    },
    messages: {
      amplitude: 'Abrí los brazos hasta la altura de los hombros.',
      symmetry: 'Subí ambos brazos a la misma altura.',
      tooHigh: 'No hace falta pasar la altura de los hombros.',
    },
    praise: ['Muy bien, brazos parejos.', 'Excelente control.'],
  },

  'extension-piernas': {
    needs: ['legs'],
    engine: rr(0.7, 0.25, 0.12, { otherMax: 0.35, minRepMs: 400 }),
    analyze: (c) => {
      const issues = common(c, 'seated', { leanBack: 15 });
      const sig = (s: S2) => {
        if (c.view === 'side') {
          const now = angle(c.b[I('hip', s)], c.b[I('knee', s)], c.b[I('ankle', s)]);
          const rest = angle(c.cal.rest[I('hip', s)], c.cal.rest[I('knee', s)], c.cal.rest[I('ankle', s)]);
          return (now - rest) / Math.max(30, 160 - rest);
        }
        const rest = dy(c.cal.rest, I('ankle', s), I('knee', s), c.cal.S);
        const now = dy(c.b, I('ankle', s), I('knee', s), c.cal.S);
        return rest > 0.2 ? (1 - now / rest) / 0.75 : 0;
      };
      for (const s of SIDES) if (kneeRiseS(c, s) > 0.12) issues.push({ key: 'thighLift', severity: 'invalid' });
      return { L: sig('L'), R: sig('R'), issues, angles: legAngles(c.b) };
    },
    messages: {
      amplitude: 'Intentá extender un poco más la rodilla, sin forzar.',
      thighLift: 'Mantené el muslo apoyado en la silla.',
      tooFast: 'Sin patear: extendé y bajá con control.',
    },
    praise: ['Muy bien, extensión completa.', 'Excelente control.'],
  },

  'elevacion-brazos': {
    needs: ['arms'],
    engine: (k) => new RiseReturnEngine({ channels: ['v'], up: 0.85 * k, start: 0.3, rest: 0.15, minRepMs: 800, maxRepMs: 9000 }),
    analyze: (c) => {
      const issues = common(c, 'seated', { leanBack: 12 });
      const e = SIDES.map((s) => {
        const r = wristElev(c, c.cal.rest, s);
        return (wristElev(c, c.b, s) - r) / (0.75 - r);
      });
      if (c.view === 'front' && Math.abs(e[0] - e[1]) > 0.4) issues.push({ key: 'symmetry', severity: 'invalid' });
      return { v: (e[0] + e[1]) / 2, issues, angles: armAngles(c.b) };
    },
    messages: {
      amplitude: 'Intentá llevar los brazos un poco más arriba, sin dolor.',
      symmetry: 'Subí ambos brazos a la vez y a la misma altura.',
      leanBack: 'Evitá arquear la zona lumbar.',
    },
    praise: ['Muy bien, brazos arriba.', 'Excelente, abdomen activo.'],
  },

  'pasos-sentado': {
    needs: ['legs'],
    engine: rr(0.3, 0.12, 0.06, { otherMax: 0.2 }),
    analyze: (c) => {
      const issues = common(c, 'seated', { leanBack: 15 });
      const o = (s: S2) => ankleOut(c, c.b, s) - ankleOut(c, c.cal.rest, s);
      return { L: o('L'), R: o('R'), issues, angles: legAngles(c.b) };
    },
    messages: {
      amplitude: 'Llevá el pie un poco más hacia el costado.',
      both: 'Un pie por vez.',
    },
    praise: ['Muy bien, buen paso.', 'Excelente ritmo.'],
  },

  'circulos-hombros': {
    needs: ['arms', 'head'],
    engine: (k, view) => view === 'side'
      ? new CircleEngine({ minR: 0.018 * k, minRepMs: 800, maxRepMs: 8000, centerAlpha: 0.04 })
      : new RiseReturnEngine({ channels: ['v'], up: 0.045 * k, start: 0.02, rest: 0.012, minRepMs: 600, maxRepMs: 8000 }),
    analyze: (c) => {
      const issues = common(c, 'any');
      const e = SIDES.map((s) => earShoulder(c, c.cal.rest, s) - earShoulder(c, c.b, s));
      const sh = mid(c.b[LM.shoulderL], c.b[LM.shoulderR]);
      const ear = mid(c.b[LM.earL], c.b[LM.earR]);
      const vec: [number, number] = [(c.cal.facing * (sh.x - ear.x)) / c.cal.S, (sh.y - ear.y) / c.cal.S];
      return { v: (e[0] + e[1]) / 2, vec, issues, angles: armAngles(c.b) };
    },
    messages: {
      amplitude: 'Hacé el círculo un poco más amplio: subí bien los hombros.',
      tooFast: 'Más lento: círculos suaves y controlados.',
    },
    praise: ['Muy bien, círculos suaves.', 'Excelente, cuello relajado.'],
  },

  'circulos-brazos': {
    needs: ['arms'],
    engine: (k) => new OscillationEngine({ amp: 0.07 * k, crossingsPerRep: 2, centerAlpha: 0.03, minRepMs: 450, maxRepMs: 6000 }),
    analyze: (c) => {
      const issues = common(c, 'any', { shrug: true });
      for (const s of SIDES) if (wristElev(c, c.b, s) < -0.5 || wristOut(c, c.b, s) < 0.55) issues.push({ key: 'armsDown', severity: 'invalid' });
      return { v: (wristElev(c, c.b, 'L') + wristElev(c, c.b, 'R')) / 2, issues, angles: armAngles(c.b) };
    },
    messages: {
      armsDown: 'Mantené los brazos extendidos a los costados. Si te cansás, bajalos y descansá.',
      tooFast: 'Círculos más lentos y controlados.',
    },
    praise: ['Muy bien, círculos controlados.', 'Excelente, brazos largos.'],
  },

  'circulos-tobillos': {
    needs: ['legs', 'feet'],
    engine: (k, view) => view === 'front'
      ? new MultiEngine([
        new CircleEngine({ minR: 0.035 * k, minRepMs: 700, maxRepMs: 8000, centerAlpha: 0.04, vecKey: 'vecL', side: 'L' }),
        new CircleEngine({ minR: 0.035 * k, minRepMs: 700, maxRepMs: 8000, centerAlpha: 0.04, vecKey: 'vecR', side: 'R' }),
      ])
      : new MultiEngine([
        new OscillationEngine({ amp: 0.03 * k, crossingsPerRep: 2, centerAlpha: 0.04, minRepMs: 700, maxRepMs: 8000, channel: 'L' }),
        new OscillationEngine({ amp: 0.03 * k, crossingsPerRep: 2, centerAlpha: 0.04, minRepMs: 700, maxRepMs: 8000, channel: 'R' }),
      ]),
    analyze: (c) => {
      const issues = common(c, 'seated');
      const dev = SIDES.map((s) => Math.abs(toeDrop(c, c.b, s) - toeDrop(c, c.cal.rest, s)));
      if (dev[0] > 0.04 && dev[1] > 0.04) issues.push({ key: 'bothFeet', severity: 'invalid' });
      for (const s of SIDES) {
        const now = angle(c.b[I('hip', s)], c.b[I('knee', s)], c.b[I('ankle', s)]);
        const rest = angle(c.cal.rest[I('hip', s)], c.cal.rest[I('knee', s)], c.cal.rest[I('ankle', s)]);
        const ankleShift = Math.hypot(c.b[I('ankle', s)].x - c.b[I('hip', s)].x - (c.cal.rest[I('ankle', s)].x - c.cal.rest[I('hip', s)].x), ankleRiseS(c, s) * c.cal.S) / c.cal.S;
        const kneeBend = c.view === 'side' && Math.abs(now - rest) > 20;
        const depth = Math.abs((c.b[I('ankle', s)].z - c.b[I('hip', s)].z) - (c.cal.rest[I('ankle', s)].z - c.cal.rest[I('hip', s)].z)) / c.cal.S;
        if (c.view === 'side' && depth > 0.2) issues.push({ key: 'legMove', severity: 'invalid' });
        if (kneeBend || ankleShift > 0.12 || Math.abs(kneeRiseS(c, s)) > 0.12) issues.push({ key: 'legMove', severity: 'invalid' });
      }
      const v = (s: S2): [number, number] => [(c.b[I('foot', s)].x - c.b[I('ankle', s)].x) / c.cal.S, toeDrop(c, c.b, s)];
      return { vecL: v('L'), vecR: v('R'), L: toeDrop(c, c.b, 'L'), R: toeDrop(c, c.b, 'R'), issues, angles: legAngles(c.b) };
    },
    messages: {
      tooFast: 'Círculos más lentos: mové solo el tobillo.',
      bothFeet: 'Hacé los círculos con un pie por vez.',
      legMove: 'La pierna queda quieta: mové solo el tobillo.',
    },
    praise: ['Muy bien, tobillo activo.', 'Excelente, pierna quieta.'],
  },

  'alcances-alternados': {
    needs: ['arms'],
    engine: rr(0.85, 0.3, 0.15, { otherMax: 0.45, minRepMs: 400 }),
    analyze: (c) => {
      const issues = common(c, 'any', { leanBack: 12 });
      const e = (s: S2) => { const r = wristElev(c, c.cal.rest, s); return (wristElev(c, c.b, s) - r) / (0.7 - r); };
      return { L: e('L'), R: e('R'), issues, angles: armAngles(c.b) };
    },
    messages: {
      amplitude: 'Estirá el brazo un poco más hacia arriba, sin dolor.',
      both: 'Un brazo por vez: el otro baja.',
      sideLean: 'No te inclines tanto hacia el costado.',
    },
    praise: ['Muy bien, buen alcance.', 'Excelente, abdomen activo.'],
  },
};

export function messageFor(exId: string, key: string): string {
  return RECOGNIZERS[exId]?.messages[key] ?? COMMON_MESSAGES[key] ?? 'Revisá la técnica del movimiento.';
}

/** Landmarks necesarios según los grupos del ejercicio. */
export function requiredLandmarks(exId: string): number[][] {
  const def = RECOGNIZERS[exId];
  const pairs: number[][] = [[LM.shoulderL, LM.shoulderR], [LM.hipL, LM.hipR]];
  if (def.needs.includes('arms')) pairs.push([LM.elbowL, LM.elbowR], [LM.wristL, LM.wristR]);
  if (def.needs.includes('legs')) pairs.push([LM.kneeL, LM.kneeR], [LM.ankleL, LM.ankleR]);
  if (def.needs.includes('feet')) pairs.push([LM.footL, LM.footR], [LM.heelL, LM.heelR]);
  if (def.needs.includes('head')) pairs.push([LM.earL, LM.earR], [LM.nose, LM.nose]);
  return pairs;
}
