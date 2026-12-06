import type { Pose } from './rig';
import { SEATED_PELVIS_OFFSET, lerpPose } from './rig';

/**
 * Animaciones individuales del instructor virtual: una por ejercicio.
 * Cada clip define la posición inicial, los fotogramas clave de un ciclo
 * (con subtítulos sincronizados) o una función paramétrica para los movimientos circulares.
 */

export interface KeyFrame { pose: Pose; dur: number; hold?: number; caption: string }
export interface Clip {
  posture: 'standing' | 'seated';
  start: Pose;
  startCaption: string;
  frames?: KeyFrame[];
  fn?: (u: number) => Pose; // u ∈ [0,1) dentro del ciclo
  fnCaptions?: [number, string][];
  cycleDur?: number;
  /** repeticiones que representa un ciclo (para tests y subtítulos) */
  repsPerCycle: number;
}

/** Amplitud de la versión suave/adaptada respecto de la demostración completa. */
export const SOFT_AMPLITUDE = 0.75;

const P = (...p: Pose[]): Pose => Object.assign({}, ...p);

export const STAND: Pose = { shAbdL: 5, shAbdR: 5, elbowFlexL: 10, elbowFlexR: 10 };
export const SEAT: Pose = {
  pelvisY: SEATED_PELVIS_OFFSET, hipFlexL: 90, hipFlexR: 90, kneeFlexL: 90, kneeFlexR: 90,
  shFlexL: 18, shFlexR: 18, shAbdL: 6, shAbdR: 6, elbowFlexL: 45, elbowFlexR: 45,
};
const SEAT_ARMS_DOWN: Pose = P(SEAT, { shFlexL: 0, shFlexR: 0, elbowFlexL: 10, elbowFlexR: 10, shAbdL: 8, shAbdR: 8 });

/** Brazos de marcha: brazo opuesto a la pierna adelante. side = pierna que sube */
const marchArms = (side: 'L' | 'R', amt = 1): Pose =>
  side === 'R'
    ? { shFlexL: 30 * amt, shFlexR: -20 * amt, elbowFlexL: 70, elbowFlexR: 40 }
    : { shFlexR: 30 * amt, shFlexL: -20 * amt, elbowFlexR: 70, elbowFlexL: 40 };

const CLIPS: Record<string, Clip> = {
  'marcha-lugar': {
    posture: 'standing', repsPerCycle: 2,
    start: P(STAND, { elbowFlexL: 50, elbowFlexR: 50 }),
    startCaption: 'Posición inicial: de pie, pies al ancho de la cadera, mirada al frente.',
    frames: [
      { pose: P(STAND, marchArms('R'), { hipFlexR: 52, kneeFlexR: 62, ankleFlexR: 12 }), dur: 0.5, caption: 'Levantá una rodilla a una altura cómoda.' },
      { pose: P(STAND, { elbowFlexL: 50, elbowFlexR: 50 }), dur: 0.45, caption: 'Bajá el pie con suavidad.' },
      { pose: P(STAND, marchArms('L'), { hipFlexL: 52, kneeFlexL: 62, ankleFlexL: 12 }), dur: 0.5, caption: 'Ahora levantá la otra rodilla.' },
      { pose: P(STAND, { elbowFlexL: 50, elbowFlexR: 50 }), dur: 0.45, caption: 'Alterná con ritmo, brazos acompañando.' },
    ],
  },
  'pasos-laterales': {
    posture: 'standing', repsPerCycle: 2,
    start: P(STAND, { pelvisX: -0.15, kneeFlexL: 8, kneeFlexR: 8, hipFlexL: 4, hipFlexR: 4 }),
    startCaption: 'Posición inicial: pies juntos y rodillas levemente flexionadas.',
    frames: [
      { pose: P(STAND, { pelvisX: 0, hipAbdL: 12, hipAbdR: 12, kneeFlexL: 12, kneeFlexR: 12, shAbdL: 35, shAbdR: 35 }), dur: 0.55, caption: 'Da un paso amplio hacia un costado.' },
      { pose: P(STAND, { pelvisX: 0.15, kneeFlexL: 8, kneeFlexR: 8, hipFlexL: 4, hipFlexR: 4 }), dur: 0.55, hold: 0.1, caption: 'Juntá el otro pie y tocá el suelo.' },
      { pose: P(STAND, { pelvisX: 0, hipAbdL: 12, hipAbdR: 12, kneeFlexL: 12, kneeFlexR: 12, shAbdL: 35, shAbdR: 35 }), dur: 0.55, caption: 'Paso hacia el otro costado.' },
      { pose: P(STAND, { pelvisX: -0.15, kneeFlexL: 8, kneeFlexR: 8, hipFlexL: 4, hipFlexR: 4 }), dur: 0.55, hold: 0.1, caption: 'Juntá los pies. Mirada al frente.' },
    ],
  },
  'elevacion-talones': {
    posture: 'standing', repsPerCycle: 1,
    start: P(STAND),
    startCaption: 'Posición inicial: de pie, pies al ancho de la cadera. Podés apoyarte en una silla.',
    frames: [
      { pose: P(STAND, { pelvisY: 0.065, ankleFlexL: 32, ankleFlexR: 32, shAbdL: 3, shAbdR: 3 }), dur: 0.9, hold: 0.5, caption: 'Subí despacio a la punta de los pies.' },
      { pose: P(STAND), dur: 0.9, hold: 0.4, caption: 'Bajá los talones lentamente, rodillas extendidas.' },
    ],
  },
  'elevacion-rodillas': {
    posture: 'standing', repsPerCycle: 2,
    start: P(STAND, { shFlexL: 35, shFlexR: 35, elbowFlexL: 80, elbowFlexR: 80 }),
    startCaption: 'Posición inicial: erguido, manos al frente como referencia de altura.',
    frames: [
      { pose: P(STAND, { hipFlexR: 88, kneeFlexR: 92, ankleFlexR: 15, shFlexL: 40, shFlexR: 25, elbowFlexL: 85, elbowFlexR: 70 }), dur: 0.6, caption: 'Elevá una rodilla hasta la altura de la cadera.' },
      { pose: P(STAND, { shFlexL: 35, shFlexR: 35, elbowFlexL: 80, elbowFlexR: 80 }), dur: 0.5, caption: 'Bajá el pie con control, sin saltar.' },
      { pose: P(STAND, { hipFlexL: 88, kneeFlexL: 92, ankleFlexL: 15, shFlexR: 40, shFlexL: 25, elbowFlexR: 85, elbowFlexL: 70 }), dur: 0.6, caption: 'Ahora la otra rodilla, torso erguido.' },
      { pose: P(STAND, { shFlexL: 35, shFlexR: 35, elbowFlexL: 80, elbowFlexR: 80 }), dur: 0.5, caption: 'Abdomen activo y respiración continua.' },
    ],
  },
  'toques-atras': {
    posture: 'standing', repsPerCycle: 2,
    start: P(STAND),
    startCaption: 'Posición inicial: pies juntos, manos a los costados o en la cintura.',
    frames: [
      { pose: P(STAND, { hipFlexR: -28, kneeFlexR: 12, ankleFlexR: 35, kneeFlexL: 12, hipFlexL: 8, pelvisY: -0.02, shFlexL: 45, shFlexR: 45, elbowFlexL: 20, elbowFlexR: 20 }), dur: 0.6, hold: 0.15, caption: 'Llevá un pie hacia atrás y tocá el suelo con la punta.' },
      { pose: P(STAND), dur: 0.55, caption: 'Volvé al centro.' },
      { pose: P(STAND, { hipFlexL: -28, kneeFlexL: 12, ankleFlexL: 35, kneeFlexR: 12, hipFlexR: 8, pelvisY: -0.02, shFlexL: 45, shFlexR: 45, elbowFlexL: 20, elbowFlexR: 20 }), dur: 0.6, hold: 0.15, caption: 'Ahora con el otro pie. Cadera de frente.' },
      { pose: P(STAND), dur: 0.55, caption: 'Torso estable, sin arquear la espalda.' },
    ],
  },
  'balanceo-brazos': {
    posture: 'standing', repsPerCycle: 2,
    start: P(STAND, { kneeFlexL: 5, kneeFlexR: 5 }),
    startCaption: 'Posición inicial: de pie, brazos relajados a los costados.',
    frames: [
      { pose: P(STAND, { shFlexR: 55, shFlexL: -35, elbowFlexL: 15, elbowFlexR: 20, kneeFlexL: 5, kneeFlexR: 5 }), dur: 0.65, caption: 'Un brazo adelante y el otro atrás.' },
      { pose: P(STAND, { kneeFlexL: 5, kneeFlexR: 5 }), dur: 0.45, caption: 'Pasá por el centro con soltura.' },
      { pose: P(STAND, { shFlexL: 55, shFlexR: -35, elbowFlexL: 20, elbowFlexR: 15, kneeFlexL: 5, kneeFlexR: 5 }), dur: 0.65, caption: 'Invertí el movimiento.' },
      { pose: P(STAND, { kneeFlexL: 5, kneeFlexR: 5 }), dur: 0.45, caption: 'Hombros relajados, lejos de las orejas.' },
    ],
  },
  'toques-laterales': {
    posture: 'standing', repsPerCycle: 2,
    start: P(STAND),
    startCaption: 'Posición inicial: pies juntos, peso centrado.',
    frames: [
      { pose: P(STAND, { hipAbdR: 26, ankleInvR: -10, pelvisX: 0.02, kneeFlexL: 10, shAbdL: 45, shAbdR: 45 }), dur: 0.6, hold: 0.15, caption: 'Extendé un pie hacia el costado y tocá el suelo.' },
      { pose: P(STAND), dur: 0.5, caption: 'Volvé al centro.' },
      { pose: P(STAND, { hipAbdL: 26, ankleInvL: -10, pelvisX: -0.02, kneeFlexR: 10, shAbdL: 45, shAbdR: 45 }), dur: 0.6, hold: 0.15, caption: 'Ahora hacia el otro lado.' },
      { pose: P(STAND), dur: 0.5, caption: 'La cadera queda estable y nivelada.' },
    ],
  },
  'pasos-adelante-atras': {
    posture: 'standing', repsPerCycle: 2,
    start: P(STAND),
    startCaption: 'Posición inicial: pies juntos, torso erguido.',
    frames: [
      { pose: P(STAND, { hipFlexR: 26, kneeFlexR: 6, ankleFlexR: -12, hipFlexL: -8, kneeFlexL: 6, pelvisZ: 0.1, pelvisY: -0.02, shFlexL: 25, shFlexR: -15 }), dur: 0.65, hold: 0.15, caption: 'Da un paso corto hacia adelante, apoyando el talón.' },
      { pose: P(STAND), dur: 0.6, caption: 'Regresá el pie a la posición inicial.' },
      { pose: P(STAND, { hipFlexL: 26, kneeFlexL: 6, ankleFlexL: -12, hipFlexR: -8, kneeFlexR: 6, pelvisZ: 0.1, pelvisY: -0.02, shFlexR: 25, shFlexL: -15 }), dur: 0.65, hold: 0.15, caption: 'Ahora con la otra pierna.' },
      { pose: P(STAND), dur: 0.6, caption: 'Rodilla alineada con el pie, mirada al frente.' },
    ],
  },
  'marcha-sentado': {
    posture: 'seated', repsPerCycle: 2,
    start: P(SEAT),
    startCaption: 'Posición inicial: sentado en la mitad delantera de la silla, espalda erguida, pies apoyados.',
    frames: [
      { pose: P(SEAT, { hipFlexR: 112, kneeFlexR: 110, shFlexL: 40, elbowFlexL: 80, shFlexR: 0, elbowFlexR: 60 }), dur: 0.5, caption: 'Elevá un pie unos centímetros, subiendo la rodilla.' },
      { pose: P(SEAT), dur: 0.45, caption: 'Bajalo con suavidad.' },
      { pose: P(SEAT, { hipFlexL: 112, kneeFlexL: 110, shFlexR: 40, elbowFlexR: 80, shFlexL: 0, elbowFlexL: 60 }), dur: 0.5, caption: 'Ahora el otro pie.' },
      { pose: P(SEAT), dur: 0.45, caption: 'Espalda erguida, brazos acompañando.' },
    ],
  },
  'rodillas-sentado': {
    posture: 'seated', repsPerCycle: 2,
    start: P(SEAT_ARMS_DOWN, { shAbdL: 20, shAbdR: 20 }),
    startCaption: 'Posición inicial: sentado erguido, manos a los costados del asiento.',
    frames: [
      { pose: P(SEAT_ARMS_DOWN, { shAbdL: 20, shAbdR: 20, hipFlexR: 132, kneeFlexR: 128, ankleFlexR: 10 }), dur: 0.8, hold: 0.2, caption: 'Elevá una rodilla hacia el pecho, sin encorvarte.' },
      { pose: P(SEAT_ARMS_DOWN, { shAbdL: 20, shAbdR: 20 }), dur: 0.7, caption: 'Bajá el pie con control.' },
      { pose: P(SEAT_ARMS_DOWN, { shAbdL: 20, shAbdR: 20, hipFlexL: 132, kneeFlexL: 128, ankleFlexL: 10 }), dur: 0.8, hold: 0.2, caption: 'Repetí con la otra rodilla.' },
      { pose: P(SEAT_ARMS_DOWN, { shAbdL: 20, shAbdR: 20 }), dur: 0.7, caption: 'Columna larga, hombros relajados.' },
    ],
  },
  'puntas-talones': {
    posture: 'seated', repsPerCycle: 1,
    start: P(SEAT),
    startCaption: 'Posición inicial: sentado, rodillas a 90° y pies apoyados.',
    frames: [
      { pose: P(SEAT, { ankleFlexL: -28, ankleFlexR: -28 }), dur: 0.6, hold: 0.15, caption: 'Elevá las puntas de los pies, talones apoyados.' },
      { pose: P(SEAT), dur: 0.35, caption: 'Apoyá las puntas…' },
      { pose: P(SEAT, { ankleFlexL: 32, ankleFlexR: 32, hipFlexL: 97, hipFlexR: 97, kneeFlexL: 98, kneeFlexR: 98 }), dur: 0.6, hold: 0.15, caption: '…y elevá los talones.' },
      { pose: P(SEAT), dur: 0.4, caption: 'Movimiento solo del tobillo.' },
    ],
  },
  'golpes-aire': {
    posture: 'seated', repsPerCycle: 2,
    start: P(SEAT, { shFlexL: 30, shFlexR: 30, elbowFlexL: 115, elbowFlexR: 115, shAbdL: 10, shAbdR: 10 }),
    startCaption: 'Posición inicial: sentado erguido, puños cerca del pecho.',
    frames: [
      { pose: P(SEAT, { shFlexR: 86, elbowFlexR: 6, shAbdR: 0, spineTwist: 10, shFlexL: 30, elbowFlexL: 115, shAbdL: 10 }), dur: 0.45, hold: 0.1, caption: 'Extendé un brazo hacia adelante, a la altura del hombro.' },
      { pose: P(SEAT, { shFlexL: 30, shFlexR: 30, elbowFlexL: 115, elbowFlexR: 115, shAbdL: 10, shAbdR: 10 }), dur: 0.45, caption: 'Recogé el puño hacia el pecho.' },
      { pose: P(SEAT, { shFlexL: 86, elbowFlexL: 6, shAbdL: 0, spineTwist: -10, shFlexR: 30, elbowFlexR: 115, shAbdR: 10 }), dur: 0.45, hold: 0.1, caption: 'Ahora el otro brazo, sin bloquear el codo.' },
      { pose: P(SEAT, { shFlexL: 30, shFlexR: 30, elbowFlexL: 115, elbowFlexR: 115, shAbdL: 10, shAbdR: 10 }), dur: 0.45, caption: 'Hombros bajos y espalda erguida.' },
    ],
  },
  'brazos-laterales': {
    posture: 'seated', repsPerCycle: 1,
    start: P(SEAT_ARMS_DOWN),
    startCaption: 'Posición inicial: sentado erguido, brazos a los costados.',
    frames: [
      { pose: P(SEAT_ARMS_DOWN, { shAbdL: 86, shAbdR: 86, elbowFlexL: 12, elbowFlexR: 12 }), dur: 1.1, hold: 0.4, caption: 'Abrí ambos brazos hasta la altura de los hombros.' },
      { pose: P(SEAT_ARMS_DOWN), dur: 1.1, hold: 0.3, caption: 'Bajalos de manera controlada.' },
    ],
  },
  'extension-piernas': {
    posture: 'seated', repsPerCycle: 2,
    start: P(SEAT),
    startCaption: 'Posición inicial: sentado, rodillas a 90°, muslos apoyados en la silla.',
    frames: [
      { pose: P(SEAT, { kneeFlexR: 14, ankleFlexR: -15 }), dur: 0.9, hold: 0.4, caption: 'Extendé una rodilla hasta estirar la pierna.' },
      { pose: P(SEAT), dur: 0.8, caption: 'Bajá el pie con control.' },
      { pose: P(SEAT, { kneeFlexL: 14, ankleFlexL: -15 }), dur: 0.9, hold: 0.4, caption: 'Ahora la otra pierna, muslo apoyado.' },
      { pose: P(SEAT), dur: 0.8, caption: 'Sin patear: movimiento lento.' },
    ],
  },
  'elevacion-brazos': {
    posture: 'seated', repsPerCycle: 1,
    start: P(SEAT_ARMS_DOWN),
    startCaption: 'Posición inicial: sentado erguido, brazos a los lados.',
    frames: [
      { pose: P(SEAT_ARMS_DOWN, { shFlexL: 172, shFlexR: 172, shAbdL: 12, shAbdR: 12, elbowFlexL: 5, elbowFlexR: 5 }), dur: 1.3, hold: 0.4, caption: 'Elevá ambos brazos por delante hasta arriba de la cabeza.' },
      { pose: P(SEAT_ARMS_DOWN), dur: 1.2, hold: 0.3, caption: 'Bajá lentamente, sin arquear la espalda.' },
    ],
  },
  'pasos-sentado': {
    posture: 'seated', repsPerCycle: 2,
    start: P(SEAT, { hipAbdL: -4, hipAbdR: -4 }),
    startCaption: 'Posición inicial: sentado erguido, pies juntos y apoyados.',
    frames: [
      { pose: P(SEAT, { hipAbdR: 28, hipAbdL: -4, kneeFlexR: 82, shAbdL: 35, shAbdR: 35, shFlexL: 0, shFlexR: 0, elbowFlexL: 15, elbowFlexR: 15 }), dur: 0.6, hold: 0.15, caption: 'Llevá un pie hacia el costado y apoyalo.' },
      { pose: P(SEAT, { hipAbdL: -4, hipAbdR: -4 }), dur: 0.55, caption: 'Volvé al centro.' },
      { pose: P(SEAT, { hipAbdL: 28, hipAbdR: -4, kneeFlexL: 82, shAbdL: 35, shAbdR: 35, shFlexL: 0, shFlexR: 0, elbowFlexL: 15, elbowFlexR: 15 }), dur: 0.6, hold: 0.15, caption: 'Ahora el otro pie.' },
      { pose: P(SEAT, { hipAbdL: -4, hipAbdR: -4 }), dur: 0.55, caption: 'Cadera bien apoyada en el asiento.' },
    ],
  },
  'circulos-hombros': {
    posture: 'standing', repsPerCycle: 1,
    start: P(STAND),
    startCaption: 'Posición inicial: brazos relajados a los costados, cuello largo.',
    cycleDur: 2.4,
    fn: (u) => {
      const a = u * Math.PI * 2;
      const elev = 0.045 * (0.5 - 0.5 * Math.cos(a)); // sube → baja
      const prot = -0.035 * Math.sin(a); // atrás en la parte alta del círculo
      return P(STAND, { shElevL: elev, shElevR: elev, shProtL: prot, shProtR: prot });
    },
    fnCaptions: [[0, 'Subí los hombros hacia las orejas.'], [0.3, 'Llevalos hacia atrás.'], [0.55, 'Bajalos.'], [0.8, 'Y levemente adelante para cerrar el círculo.']],
  },
  'circulos-brazos': {
    posture: 'standing', repsPerCycle: 1,
    start: P(STAND, { shAbdL: 85, shAbdR: 85, elbowFlexL: 8, elbowFlexR: 8 }),
    startCaption: 'Posición inicial: brazos abiertos a la altura de los hombros.',
    cycleDur: 1.6,
    fn: (u) => {
      const a = u * Math.PI * 2;
      const abd = 85 + 13 * Math.sin(a);
      const fl = 14 * Math.cos(a);
      return P(STAND, { shAbdL: abd, shAbdR: abd, shFlexL: fl, shFlexR: fl, elbowFlexL: 8, elbowFlexR: 8 });
    },
    fnCaptions: [[0, 'Dibujá círculos controlados con ambos brazos.'], [0.5, 'Brazos largos, hombros lejos de las orejas.']],
  },
  'circulos-tobillos': {
    posture: 'seated', repsPerCycle: 1,
    start: P(SEAT, { kneeFlexR: 45 }),
    startCaption: 'Posición inicial: sentado, una pierna levemente extendida.',
    cycleDur: 2.2,
    fn: (u) => {
      const a = u * Math.PI * 2;
      return P(SEAT, { kneeFlexR: 45, ankleFlexR: 24 * Math.sin(a), ankleInvR: 24 * Math.cos(a) });
    },
    fnCaptions: [[0, 'Dibujá círculos lentos con la punta del pie.'], [0.5, 'Mové solo el tobillo; la pierna queda quieta.']],
  },
  'alcances-alternados': {
    posture: 'standing', repsPerCycle: 2,
    start: P(STAND),
    startCaption: 'Posición inicial: de pie (o sentado), brazos a los costados.',
    frames: [
      { pose: P(STAND, { shFlexR: 172, shAbdR: 10, elbowFlexR: 4, spineSide: 5, pelvisY: 0.01 }), dur: 0.85, hold: 0.25, caption: 'Estirá un brazo hacia arriba, como alcanzando algo.' },
      { pose: P(STAND), dur: 0.7, caption: 'Bajalo con control.' },
      { pose: P(STAND, { shFlexL: 172, shAbdL: 10, elbowFlexL: 4, spineSide: -5, pelvisY: 0.01 }), dur: 0.85, hold: 0.25, caption: 'Ahora el otro brazo.' },
      { pose: P(STAND), dur: 0.7, caption: 'Abdomen activo, mirada al frente.' },
    ],
  },
};

/** Versión sentada para los ejercicios de movilidad que pueden hacerse de ambas formas. */
const SEATED_VARIANT: Record<string, (p: Pose) => Pose> = {
  'circulos-hombros': (p) => P(p, { pelvisY: SEAT.pelvisY, hipFlexL: 90, hipFlexR: 90, kneeFlexL: 90, kneeFlexR: 90 }),
  'circulos-brazos': (p) => P(p, { pelvisY: SEAT.pelvisY, hipFlexL: 90, hipFlexR: 90, kneeFlexL: 90, kneeFlexR: 90 }),
  'alcances-alternados': (p) => P(p, { pelvisY: SEAT.pelvisY, hipFlexL: 90, hipFlexR: 90, kneeFlexL: 90, kneeFlexR: 90 }),
};

export function getClip(id: string): Clip {
  const c = CLIPS[id];
  if (!c) throw new Error(`Sin animación para ${id}`);
  return c;
}
export const hasSeatedVariant = (id: string) => id in SEATED_VARIANT;

export function cycleDuration(c: Clip): number {
  if (c.fn) return c.cycleDur ?? 2;
  return c.frames!.reduce((s, f) => s + f.dur + (f.hold ?? 0), 0);
}

const ease = (t: number) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, t)));

export interface SampleOpts { amplitude?: number; seated?: boolean }

/** Pose del clip en el instante t (segundos dentro de un ciclo) y subtítulo activo. */
export function sampleCycle(id: string, t: number, opts: SampleOpts = {}): { pose: Pose; caption: string; phase: number } {
  const c = getClip(id);
  const dur = cycleDuration(c);
  const tt = ((t % dur) + dur) % dur;
  let pose: Pose;
  let caption = '';
  if (c.fn) {
    const u = tt / dur;
    pose = c.fn(u);
    for (const [at, cap] of c.fnCaptions ?? []) if (u >= at) caption = cap;
  } else {
    const fr = c.frames!;
    let acc = 0;
    let prev = fr[fr.length - 1].pose;
    pose = prev;
    for (const f of fr) {
      const segEnd = acc + f.dur;
      const holdEnd = segEnd + (f.hold ?? 0);
      if (tt < holdEnd) {
        pose = tt < segEnd ? lerpPose(prev, f.pose, ease((tt - acc) / f.dur)) : f.pose;
        caption = f.caption;
        break;
      }
      acc = holdEnd;
      prev = f.pose;
    }
  }
  const amp = opts.amplitude ?? 1;
  if (amp !== 1) pose = lerpPose(c.start, pose, amp);
  if (opts.seated && SEATED_VARIANT[id]) pose = SEATED_VARIANT[id](pose);
  return { pose, caption, phase: tt / dur };
}

export function startPose(id: string, opts: SampleOpts = {}): Pose {
  const c = getClip(id);
  return opts.seated && SEATED_VARIANT[id] ? SEATED_VARIANT[id](c.start) : c.start;
}

export function clipPosture(id: string, opts: SampleOpts = {}): 'standing' | 'seated' {
  return opts.seated && SEATED_VARIANT[id] ? 'seated' : getClip(id).posture;
}
