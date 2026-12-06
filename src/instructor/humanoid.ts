import * as THREE from 'three';
import { DIM, createRig, type Rig, type Side } from './rig';

/**
 * Apariencia humana del instructor: malla 3D articulada montada sobre el esqueleto digital.
 * Cada segmento corporal es hijo de su articulación, por lo que sigue exactamente la pose.
 */

const mat = (color: string, roughness = 0.65, metalness = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

export interface HumanoidLook {
  skin: string; shirt: string; shorts: string; shoes: string; hair: string;
}
export const DEFAULT_LOOK: HumanoidLook = {
  skin: '#d6a07c', shirt: '#14b8a6', shorts: '#1e293b', shoes: '#f8fafc', hair: '#3a2618',
};

function add(parent: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, pos?: [number, number, number], scale?: [number, number, number], rot?: [number, number, number]) {
  const mesh = new THREE.Mesh(geo, m);
  if (pos) mesh.position.set(...pos);
  if (scale) mesh.scale.set(...scale);
  if (rot) mesh.rotation.set(...rot);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/** Segmento de extremidad con perfil anatómico (más ancho en el vientre muscular). */
function limb(parent: THREE.Object3D, length: number, rTop: number, rBot: number, bulge: number, m: THREE.Material) {
  const pts: THREE.Vector2[] = [];
  const N = 14;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const r = rTop + (rBot - rTop) * t + bulge * 2.2 * Math.sin(Math.PI * Math.pow(t, 0.7));
    pts.push(new THREE.Vector2(Math.max(0.001, r), -t * length));
  }
  add(parent, new THREE.LatheGeometry(pts, 24), m);
  add(parent, new THREE.SphereGeometry(rTop * 0.97, 20, 14), m);
}

export function createHumanoid(look: HumanoidLook = DEFAULT_LOOK): Rig {
  const rig = createRig();
  const J = rig.joints;
  const skin = mat(look.skin, 0.55);
  const shirt = mat(look.shirt, 0.8);
  const shorts = mat(look.shorts, 0.85);
  const shoe = mat(look.shoes, 0.5);
  const sole = mat('#334155', 0.9);
  const hair = mat(look.hair, 0.9);
  const white = mat('#ffffff', 0.3);
  const iris = mat('#2b1a10', 0.3);
  const lip = mat('#b36a5e', 0.6);

  // ── Pelvis y torso ──
  add(J.pelvis, new THREE.SphereGeometry(1, 28, 20), shorts, [0, -0.02, 0], [0.165, 0.12, 0.115]);
  const abdomen = [
    new THREE.Vector2(0.135, 0), new THREE.Vector2(0.14, 0.06), new THREE.Vector2(0.135, 0.14),
    new THREE.Vector2(0.145, 0.2), new THREE.Vector2(0.16, 0.25),
  ];
  const abd = add(J.spine, new THREE.LatheGeometry(abdomen, 28), shirt, [0, -0.02, 0], [1.05, 1, 0.72]);
  abd.geometry.computeVertexNormals();
  add(J.chest, new THREE.SphereGeometry(1, 30, 22), shirt, [0, 0.1, 0], [0.2, 0.17, 0.12]);
  add(J.chest, new THREE.CapsuleGeometry(0.06, 0.3, 8, 16), shirt, [0, 0.18, -0.005], [1, 1, 0.9], [0, 0, Math.PI / 2]);
  // cuello
  add(J.neck, new THREE.CylinderGeometry(0.045, 0.052, 0.12, 18), skin, [0, 0.03, 0]);

  // ── Cabeza ──
  const head = new THREE.Group();
  head.position.set(0, DIM.headCenter, 0);
  J.head.add(head);
  add(head, new THREE.SphereGeometry(0.1, 36, 28), skin, [0, 0, 0], [0.95, 1.15, 1.05]);
  add(head, new THREE.SphereGeometry(0.06, 20, 14), skin, [0, -0.06, 0.035], [1.05, 0.8, 1]); // mandíbula
  add(head, new THREE.SphereGeometry(0.104, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.52), hair, [0, 0.012, -0.006], [0.98, 1.18, 1.1], [-0.25, 0, 0]);
  add(head, new THREE.SphereGeometry(0.07, 20, 14), hair, [0, 0.01, -0.07], [1.25, 1.35, 0.8]);
  for (const s of [1, -1]) {
    add(head, new THREE.SphereGeometry(0.0165, 14, 10), white, [s * 0.034, 0.02, 0.09], [1.2, 0.85, 0.6]);
    add(head, new THREE.SphereGeometry(0.0085, 12, 8), iris, [s * 0.034, 0.02, 0.1]);
    add(head, new THREE.BoxGeometry(0.035, 0.006, 0.01), hair, [s * 0.035, 0.047, 0.095], undefined, [0, 0, s * -0.12]);
    add(head, new THREE.SphereGeometry(0.02, 12, 10), skin, [s * 0.097, 0.005, 0], [0.5, 1.1, 0.8]); // orejas
  }
  add(head, new THREE.ConeGeometry(0.013, 0.04, 12), skin, [0, -0.005, 0.11], undefined, [Math.PI / 2.4, 0, 0]);
  add(head, new THREE.TorusGeometry(0.018, 0.0045, 8, 16, Math.PI), lip, [0, -0.045, 0.094], [1, 0.7, 1], [0, 0, Math.PI]);

  // ── Extremidades ──
  for (const s of ['L', 'R'] as Side[]) {
    const sh = J[`shoulder${s}`];
    const el = J[`elbow${s}`];
    const wr = J[`wrist${s}`];
    add(sh, new THREE.SphereGeometry(0.058, 20, 14), shirt, [0, -0.01, 0]); // deltoides con manga
    const sleeve = new THREE.Object3D();
    sh.add(sleeve);
    limb(sleeve, 0.12, 0.056, 0.05, 0.004, shirt);
    const upper = new THREE.Object3D();
    upper.position.y = -0.1;
    sh.add(upper);
    limb(upper, DIM.upperArm - 0.1, 0.045, 0.036, 0.006, skin);
    limb(el, DIM.forearm, 0.036, 0.026, 0.008, skin);
    // mano
    add(wr, new THREE.SphereGeometry(1, 16, 12), skin, [0, -0.045, 0.005], [0.03, 0.055, 0.02]);
    add(wr, new THREE.CapsuleGeometry(0.009, 0.03, 4, 8), skin, [0, -0.03, 0.025], undefined, [0.5, 0, 0]);

    const hip = J[`hip${s}`];
    const kn = J[`knee${s}`];
    const an = J[`ankle${s}`];
    const shortLeg = new THREE.Object3D();
    hip.add(shortLeg);
    limb(shortLeg, 0.2, 0.088, 0.075, 0.006, shorts);
    const thigh = new THREE.Object3D();
    thigh.position.y = -0.18;
    hip.add(thigh);
    limb(thigh, DIM.thigh - 0.18, 0.068, 0.05, 0.004, skin);
    limb(kn, DIM.shin, 0.05, 0.032, 0.012, skin);
    // calcetín + zapatilla
    add(an, new THREE.CylinderGeometry(0.034, 0.036, 0.05, 14), white, [0, 0.0, 0]);
    add(an, new THREE.CapsuleGeometry(0.043, 0.16, 6, 14), shoe, [0, -0.035, 0.055], [1, 0.85, 1], [Math.PI / 2, 0, 0]);
    add(an, new THREE.BoxGeometry(0.085, 0.012, 0.25), sole, [0, -0.068, 0.055]);
  }
  rig.root.traverse((o) => { o.frustumCulled = false; });
  return rig;
}

export function createChair(): THREE.Group {
  const g = new THREE.Group();
  const wood = mat('#8b5e3c', 0.7);
  const metal = mat('#475569', 0.4, 0.6);
  const seatTop = 0.4;
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 0.44), wood);
  seat.position.set(0, seatTop - 0.02, 0.12);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.42, 0.035), wood);
  back.position.set(0, seatTop + 0.25, -0.12);
  back.rotation.x = -0.08;
  g.add(seat, back);
  for (const [x, z] of [[0.2, 0.31], [-0.2, 0.31], [0.2, -0.08], [-0.2, -0.08]]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, seatTop - 0.04, 10), metal);
    leg.position.set(x, (seatTop - 0.04) / 2, z);
    g.add(leg);
  }
  for (const x of [0.2, -0.2]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.5, 10), metal);
    post.position.set(x, seatTop + 0.2, -0.11);
    g.add(post);
  }
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}
