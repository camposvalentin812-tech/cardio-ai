import * as THREE from 'three';
import { applyPose, createRig, type MarkerName, type Rig } from '../instructor/rig';
import { cycleDuration, getClip, sampleCycle, startPose, type SampleOpts } from '../instructor/clips';
import type { Body } from '../vision/geometry';
import type { View } from '../types';

/**
 * Genera landmarks sintéticos (formato MediaPipe, 33 puntos) a partir del
 * esqueleto del instructor virtual. Se usa para:
 *  - verificar automáticamente que cada reconocedor cuenta la demostración de su ejercicio;
 *  - el "modo simulación" de la app, que permite probar el flujo sin cámara.
 */

const MAP: (MarkerName | [MarkerName, number])[] = [
  'nose', 'eyeL', 'eyeL', 'eyeL', 'eyeR', 'eyeR', 'eyeR', 'earL', 'earR', ['nose', -0.04], ['nose', -0.04],
  'shoulderL', 'shoulderR', 'elbowL', 'elbowR', 'wristL', 'wristR',
  'indexL', 'indexR', 'indexL', 'indexR', 'indexL', 'indexR',
  'hipL', 'hipR', 'kneeL', 'kneeR', 'ankleL', 'ankleR', 'heelL', 'heelR', 'toeL', 'toeR',
];

export interface ProjectOpts { view: View; width?: number; height?: number; pxPerM?: number; noise?: number; offsetX?: number; rng?: () => number }

const v = new THREE.Vector3();
export function projectRig(rig: Rig, o: ProjectOpts): Body {
  const W = o.width ?? 640, H = o.height ?? 480, k = o.pxPerM ?? 230;
  const cx = W / 2 + (o.offsetX ?? 0), cy = H * 0.5 + 0.9 * k;
  const hip = new THREE.Vector3();
  rig.joints.hipL.getWorldPosition(v); hip.copy(v);
  rig.joints.hipR.getWorldPosition(v); hip.add(v).multiplyScalar(0.5);
  const rnd = o.rng ?? Math.random;
  const gauss = () => (o.noise ? (rnd() + rnd() + rnd() - 1.5) * o.noise * 1.4 : 0);
  return MAP.map((m) => {
    const [name, dy] = Array.isArray(m) ? m : [m, 0];
    rig.markers[name].getWorldPosition(v);
    v.y += dy;
    if (o.view === 'front') return { x: cx + k * v.x + gauss(), y: cy - k * v.y + gauss(), z: -k * (v.z - hip.z) + gauss(), v: 0.98 };
    return { x: cx - k * v.z + gauss(), y: cy - k * v.y + gauss(), z: -k * (v.x - hip.x) + gauss(), v: 0.95 };
  });
}

/** Generador de cuadros sintéticos para un ejercicio. */
export class SyntheticPerformer {
  rig = createRig();
  constructor(public exId: string, public view: View, public opts: SampleOpts = {}, public noise = 0) {}
  restBody(): Body {
    applyPose(this.rig, startPose(this.exId, this.opts));
    return projectRig(this.rig, { view: this.view, noise: this.noise });
  }
  /** cuerpo en t segundos de ejecución continua del ciclo */
  bodyAt(t: number): Body {
    applyPose(this.rig, sampleCycle(this.exId, t, this.opts).pose);
    return projectRig(this.rig, { view: this.view, noise: this.noise });
  }
  cycleDur() { return cycleDuration(getClip(this.exId)); }
  repsPerCycle() { return getClip(this.exId).repsPerCycle; }
}

/** Convierte landmarks normalizados de MediaPipe a unidades de píxel. */
export function toBody(lms: { x: number; y: number; z: number; visibility?: number }[], W: number, H: number): Body {
  return lms.map((l) => ({ x: l.x * W, y: l.y * H, z: l.z * W, v: l.visibility ?? 1 }));
}
