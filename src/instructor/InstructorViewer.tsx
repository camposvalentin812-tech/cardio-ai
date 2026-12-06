import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { applyPose } from './rig';
import { createChair, createHumanoid } from './humanoid';
import { SOFT_AMPLITUDE, clipPosture, cycleDuration, getClip, sampleCycle, startPose } from './clips';
import type { View } from '../types';

export type DemoStage = 'inicial' | 'demostracion' | 'final';

export interface InstructorState { stage: DemoStage; caption: string; progress: number; cycle: number }

interface Props {
  exerciseId: string;
  view: View;
  playing: boolean;
  speed: number;
  soft: boolean;
  seated: boolean;
  loop: boolean;
  restartKey: number;
  cycles?: number;
  onState?: (s: InstructorState) => void;
  onEnded?: () => void;
  compact?: boolean;
}

const INTRO = 2.6;
const OUTRO = 2.2;

export default function InstructorViewer(p: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const propsRef = useRef(p);
  propsRef.current = p;
  const timeRef = useRef(0);
  const sceneRef = useRef<{ chair: THREE.Object3D; camTarget: { pos: THREE.Vector3; look: THREE.Vector3 } } | null>(null);

  // reinicio
  useEffect(() => { timeRef.current = 0; }, [p.restartKey, p.exerciseId, p.soft, p.seated]);

  useEffect(() => {
    const mount = mountRef.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 50);
    camera.position.set(0.35, 1.15, 3.3);

    scene.add(new THREE.HemisphereLight('#e0f2fe', '#1e293b', 1.4));
    const key = new THREE.DirectionalLight('#ffffff', 2.4);
    key.position.set(2, 4, 3);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -2; key.shadow.camera.right = 2; key.shadow.camera.top = 2.5; key.shadow.camera.bottom = -1;
    key.shadow.bias = -0.0005;
    scene.add(key);
    const rim = new THREE.DirectionalLight('#7dd3fc', 1.2);
    rim.position.set(-3, 2.5, -2);
    scene.add(rim);

    const floor = new THREE.Mesh(new THREE.CircleGeometry(2.2, 64), new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.95 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.58, 64), new THREE.MeshBasicMaterial({ color: '#ff4d6d', transparent: true, opacity: 0.5 }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.002;
    scene.add(ring);

    const rig = createHumanoid();
    scene.add(rig.root);
    const chair = createChair();
    scene.add(chair);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.enablePan = false;
    controls.minDistance = 1.6;
    controls.maxDistance = 6;
    controls.maxPolarAngle = Math.PI * 0.52;
    let userOrbiting = false;
    controls.addEventListener('start', () => { userOrbiting = true; });

    const camTarget = { pos: camera.position.clone(), look: new THREE.Vector3(0, 0.9, 0) };
    sceneRef.current = { chair, camTarget };
    controls.target.copy(camTarget.look);
    let lastTargetKey = '';

    const resize = () => {
      const w = mount.clientWidth || 300;
      const h = mount.clientHeight || 300;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(mount);
    resize();

    let raf = 0;
    let last = performance.now();
    let lastStageKey = '';
    let endedFired = false;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const now = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const P = propsRef.current;
      if (P.playing) timeRef.current += dt * P.speed;

      const opts = { amplitude: P.soft ? SOFT_AMPLITUDE : 1, seated: P.seated };
      const clip = getClip(P.exerciseId);
      const cyc = cycleDuration(clip);
      const cycles = P.cycles ?? 4;
      const total = INTRO + cyc * cycles + OUTRO;
      let t = timeRef.current;
      if (t >= total) {
        if (P.loop) { timeRef.current = t = t % total; endedFired = false; }
        else { t = total - 1e-3; if (!endedFired) { endedFired = true; P.onEnded?.(); } }
      } else endedFired = false;

      let stage: InstructorState['stage'];
      let caption: string;
      let cycleIdx = 0;
      const sp = startPose(P.exerciseId, opts);
      if (t < INTRO) {
        stage = 'inicial';
        caption = clip.startCaption;
        applyPose(rig, sp);
      } else if (t < INTRO + cyc * cycles) {
        stage = 'demostracion';
        const tc = t - INTRO;
        cycleIdx = Math.floor(tc / cyc);
        const s = sampleCycle(P.exerciseId, tc, opts);
        caption = s.caption;
        applyPose(rig, s.pose);
      } else {
        stage = 'final';
        caption = 'Posición final: volvé a la posición inicial y respirá con calma.';
        applyPose(rig, sp);
      }
      const seated = clipPosture(P.exerciseId, opts) === 'seated';
      chair.visible = seated;

      const stageKey = `${stage}|${caption}|${cycleIdx}`;
      if (stageKey !== lastStageKey) {
        lastStageKey = stageKey;
        P.onState?.({ stage, caption, progress: t / total, cycle: cycleIdx });
      }

      // transición suave de cámara cuando cambia la vista
      const tk = `${camTarget.pos.toArray().join()}|${camTarget.look.toArray().join()}`;
      if (tk !== lastTargetKey) { lastTargetKey = tk; userOrbiting = false; }
      if (!userOrbiting) {
        camera.position.lerp(camTarget.pos, 0.08);
        controls.target.lerp(camTarget.look, 0.08);
      }
      controls.update();
      renderer.render(scene, camera);
    };
    tick();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      renderer.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.geometry.dispose();
          (Array.isArray(m.material) ? m.material : [m.material]).forEach((mm) => mm.dispose());
        }
      });
      mount.removeChild(renderer.domElement);
      sceneRef.current = null;
    };
  }, []);

  // vista frontal / lateral
  useEffect(() => {
    const s = sceneRef.current;
    if (!s) return;
    const seated = clipPosture(p.exerciseId, { seated: p.seated }) === 'seated';
    const y = seated ? 0.75 : 1.0;
    s.camTarget.look.set(0, seated ? 0.62 : 0.9, seated ? 0.1 : 0);
    if (p.view === 'front') s.camTarget.pos.set(0.35, y + 0.15, 3.3);
    else s.camTarget.pos.set(3.3, y + 0.15, 0.35);
  }, [p.view, p.exerciseId, p.seated]);

  return <div ref={mountRef} className={p.compact ? 'instructor-canvas compact' : 'instructor-canvas'} aria-label="Instructor virtual 3D" />;
}
