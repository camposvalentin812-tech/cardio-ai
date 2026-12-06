import * as THREE from 'three';

/**
 * Esqueleto digital del instructor virtual.
 * Jerarquía de articulaciones (Object3D) con proporciones humanas (≈1,78 m).
 * El personaje mira hacia +Z; su izquierda es +X. Y es arriba.
 * Este módulo no depende de WebGL: se usa también en los tests para generar
 * landmarks sintéticos a partir de las animaciones.
 */

export const DIM = {
  pelvisY: 0.95,
  hipX: 0.09,
  hipY: -0.05,
  thigh: 0.42,
  shin: 0.41,
  ankleH: 0.07,
  spine: 0.25,
  chest: 0.22,
  shoulderX: 0.19,
  shoulderY: 0.19,
  upperArm: 0.29,
  forearm: 0.26,
  hand: 0.09,
  neck: 0.1,
  headCenter: 0.12,
};
export const SEATED_PELVIS_OFFSET = -(DIM.thigh + 0.0); // pelvis baja 0,42 m → muslo horizontal a 0,48 m

export type Side = 'L' | 'R';
export type JointName =
  | 'root' | 'pelvis' | 'spine' | 'chest' | 'neck' | 'head'
  | 'shoulderL' | 'shoulderR' | 'elbowL' | 'elbowR' | 'wristL' | 'wristR'
  | 'hipL' | 'hipR' | 'kneeL' | 'kneeR' | 'ankleL' | 'ankleR';

export type MarkerName =
  | 'nose' | 'earL' | 'earR' | 'eyeL' | 'eyeR'
  | 'shoulderL' | 'shoulderR' | 'elbowL' | 'elbowR' | 'wristL' | 'wristR'
  | 'hipL' | 'hipR' | 'kneeL' | 'kneeR' | 'ankleL' | 'ankleR'
  | 'heelL' | 'heelR' | 'toeL' | 'toeR' | 'indexL' | 'indexR';

export interface Rig {
  root: THREE.Object3D;
  joints: Record<JointName, THREE.Object3D>;
  markers: Record<MarkerName, THREE.Object3D>;
  /** posiciones de reposo de los hombros (para encogimientos) */
  shoulderRest: Record<Side, THREE.Vector3>;
}

function j(name: string, parent: THREE.Object3D, x: number, y: number, z: number) {
  const o = new THREE.Object3D();
  o.name = name;
  o.position.set(x, y, z);
  parent.add(o);
  return o;
}

export function createRig(): Rig {
  const root = new THREE.Object3D();
  root.name = 'instructor';
  const pelvis = j('pelvis', root, 0, DIM.pelvisY, 0);
  const spine = j('spine', pelvis, 0, 0.05, 0);
  const chest = j('chest', spine, 0, DIM.spine, 0);
  const neck = j('neck', chest, 0, DIM.chest, 0);
  const head = j('head', neck, 0, DIM.neck, 0);

  const joints = { root, pelvis, spine, chest, neck, head } as Record<JointName, THREE.Object3D>;
  const markers = {} as Record<MarkerName, THREE.Object3D>;

  for (const s of ['L', 'R'] as Side[]) {
    const sx = s === 'L' ? 1 : -1;
    const sh = j(`shoulder${s}`, chest, sx * DIM.shoulderX, DIM.shoulderY, 0);
    const el = j(`elbow${s}`, sh, 0, -DIM.upperArm, 0);
    const wr = j(`wrist${s}`, el, 0, -DIM.forearm, 0);
    const hip = j(`hip${s}`, pelvis, sx * DIM.hipX, DIM.hipY, 0);
    const kn = j(`knee${s}`, hip, 0, -DIM.thigh, 0);
    const an = j(`ankle${s}`, kn, 0, -DIM.shin, 0);
    Object.assign(joints, {
      [`shoulder${s}`]: sh, [`elbow${s}`]: el, [`wrist${s}`]: wr,
      [`hip${s}`]: hip, [`knee${s}`]: kn, [`ankle${s}`]: an,
    });
    Object.assign(markers, {
      [`shoulder${s}`]: sh, [`elbow${s}`]: el, [`wrist${s}`]: wr,
      [`hip${s}`]: hip, [`knee${s}`]: kn, [`ankle${s}`]: an,
      [`heel${s}`]: j(`heel${s}`, an, 0, -0.05, -0.05),
      [`toe${s}`]: j(`toe${s}`, an, 0, -0.06, 0.17),
      [`index${s}`]: j(`index${s}`, wr, 0, -DIM.hand * 0.9, 0),
      [`ear${s}`]: j(`ear${s}`, head, sx * 0.1, DIM.headCenter, 0),
      [`eye${s}`]: j(`eye${s}`, head, sx * 0.035, DIM.headCenter + 0.02, 0.095),
    });
  }
  markers.nose = j('noseMarker', head, 0, DIM.headCenter - 0.01, 0.115);

  const shoulderRest = { L: joints.shoulderL.position.clone(), R: joints.shoulderR.position.clone() };
  return { root, joints, markers, shoulderRest };
}

/**
 * Pose semántica (grados y metros). Todas las claves son opcionales (0 por defecto).
 *  hipFlex+: rodilla hacia adelante · hipAbd+: pierna hacia afuera · kneeFlex+: talón hacia atrás
 *  ankleFlex+: punta hacia abajo (flexión plantar) · ankleInv+: planta hacia adentro
 *  shFlex+: brazo hacia adelante/arriba · shAbd+: brazo hacia afuera · elbowFlex+: flexión de codo
 *  shElev (m)+: encoger hombro · shProt (m)+: hombro hacia adelante
 *  spineFlex+: inclinarse adelante · spineSide+: inclinarse a la izquierda · spineTwist+: girar a la izquierda
 */
export type PoseKey =
  | 'pelvisX' | 'pelvisY' | 'pelvisZ' | 'pelvisRotY'
  | 'spineFlex' | 'spineSide' | 'spineTwist' | 'neckFlex'
  | `hipFlex${Side}` | `hipAbd${Side}` | `kneeFlex${Side}` | `ankleFlex${Side}` | `ankleInv${Side}`
  | `shFlex${Side}` | `shAbd${Side}` | `elbowFlex${Side}` | `shElev${Side}` | `shProt${Side}` | `armRot${Side}`;
export type Pose = Partial<Record<PoseKey, number>>;

const D = THREE.MathUtils.DEG2RAD;

export function applyPose(rig: Rig, p: Pose) {
  const J = rig.joints;
  const g = (k: PoseKey) => p[k] ?? 0;
  J.pelvis.position.set(g('pelvisX'), DIM.pelvisY + g('pelvisY'), g('pelvisZ'));
  J.pelvis.rotation.set(0, g('pelvisRotY') * D, 0);
  // repartimos la flexión de columna entre lumbar y torácica
  J.spine.rotation.set(g('spineFlex') * 0.5 * D, g('spineTwist') * 0.5 * D, -g('spineSide') * 0.5 * D);
  J.chest.rotation.set(g('spineFlex') * 0.5 * D, g('spineTwist') * 0.5 * D, -g('spineSide') * 0.5 * D);
  J.neck.rotation.set(g('neckFlex') * D, 0, 0);
  J.head.rotation.set(0, 0, 0);

  for (const s of ['L', 'R'] as Side[]) {
    const sx = s === 'L' ? 1 : -1;
    const hip = J[`hip${s}` as JointName];
    hip.rotation.order = 'XYZ';
    hip.rotation.set(-g(`hipFlex${s}`) * D, 0, sx * g(`hipAbd${s}`) * D);
    J[`knee${s}` as JointName].rotation.set(g(`kneeFlex${s}`) * D, 0, 0);
    const an = J[`ankle${s}` as JointName];
    an.rotation.set(g(`ankleFlex${s}`) * D, 0, -sx * g(`ankleInv${s}`) * D);

    const sh = J[`shoulder${s}` as JointName];
    const rest = rig.shoulderRest[s];
    sh.position.set(rest.x, rest.y + g(`shElev${s}`), rest.z + g(`shProt${s}`));
    sh.rotation.order = 'XYZ';
    sh.rotation.set(-g(`shFlex${s}`) * D, sx * g(`armRot${s}`) * D, sx * g(`shAbd${s}`) * D);
    J[`elbow${s}` as JointName].rotation.set(-g(`elbowFlex${s}`) * D, 0, 0);
  }
  rig.root.updateMatrixWorld(true);
}

/** Interpolación lineal de poses (se aplica easing externamente). */
export function lerpPose(a: Pose, b: Pose, t: number): Pose {
  const out: Pose = {};
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<PoseKey>;
  for (const k of keys) out[k] = (a[k] ?? 0) + ((b[k] ?? 0) - (a[k] ?? 0)) * t;
  return out;
}
