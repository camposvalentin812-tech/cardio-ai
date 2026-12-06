import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import type { Body } from './geometry';
import { bbox } from './geometry';
import { smoothBody } from './smoothing';
import { toBody } from '../sim/synthetic';

/**
 * Motor de detección corporal con MediaPipe Pose Landmarker.
 * Todo el análisis ocurre en el dispositivo: el video nunca sale del navegador.
 * Solo se descarga el modelo (.task) desde el repositorio oficial de Google.
 */

const MODEL_URL: Record<'lite' | 'full', string> = {
  lite: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task',
  full: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task',
};

let cached: { key: string; lm: PoseLandmarker } | null = null;

export async function loadPoseLandmarker(variant: 'lite' | 'full', numPoses: number): Promise<PoseLandmarker> {
  const key = `${variant}|${numPoses}`;
  if (cached?.key === key) return cached.lm;
  cached?.lm.close();
  cached = null;
  const vision = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
  const make = (delegate: 'GPU' | 'CPU') => PoseLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: MODEL_URL[variant], delegate },
    runningMode: 'VIDEO',
    numPoses,
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
  let lm: PoseLandmarker;
  try { lm = await make('GPU'); } catch { lm = await make('CPU'); }
  cached = { key, lm };
  return lm;
}

export interface Track { id: number; body: Body; raw: Body; lastSeen: number; color: string; age: number }

const COLORS = ['#22d3ee', '#a78bfa', '#fbbf24', '#f472b6', '#4ade80'];

/**
 * Seguimiento de varias personas entre cuadros: asigna un identificador estable
 * a cada cuerpo (emparejando por posición del tronco) para no mezclar articulaciones.
 */
export class PersonTracker {
  tracks: Track[] = [];
  private nextId = 1;

  update(bodies: Body[], now: number, W: number): Track[] {
    const centers = bodies.map((b) => { const bb = bbox(b); return { x: bb.cx, y: bb.cy }; });
    const used = new Set<number>();
    const pairs: { ti: number; bi: number; d: number }[] = [];
    this.tracks.forEach((tr, ti) => {
      const bb = bbox(tr.body);
      centers.forEach((c, bi) => pairs.push({ ti, bi, d: Math.hypot(c.x - bb.cx, c.y - bb.cy) }));
    });
    pairs.sort((a, b) => a.d - b.d);
    const matchedTracks = new Set<number>();
    for (const p of pairs) {
      if (matchedTracks.has(p.ti) || used.has(p.bi) || p.d > W * 0.25) continue;
      matchedTracks.add(p.ti); used.add(p.bi);
      const tr = this.tracks[p.ti];
      tr.raw = bodies[p.bi];
      tr.body = smoothBody(tr.body, bodies[p.bi], 0.55);
      tr.lastSeen = now;
      tr.age++;
    }
    bodies.forEach((b, bi) => {
      if (used.has(bi)) return;
      const id = this.nextId++;
      this.tracks.push({ id, body: b, raw: b, lastSeen: now, color: COLORS[(id - 1) % COLORS.length], age: 1 });
    });
    this.tracks = this.tracks.filter((t) => now - t.lastSeen < 1200);
    return this.tracks;
  }

  visible(now: number) { return this.tracks.filter((t) => now - t.lastSeen < 120); }
  reset() { this.tracks = []; }
}

export function detectBodies(lm: PoseLandmarker, video: HTMLVideoElement, ts: number): Body[] {
  const res = lm.detectForVideo(video, ts);
  const W = video.videoWidth, H = video.videoHeight;
  return res.landmarks.map((l) => toBody(l, W, H));
}

/** Persona principal por defecto: la más grande (más cercana) y centrada. */
export function pickDefault(tracks: Track[], W: number): number | null {
  let best: Track | null = null;
  let score = -Infinity;
  for (const t of tracks) {
    const bb = bbox(t.body);
    const s = bb.area - Math.abs(bb.cx - W / 2) * 40;
    if (s > score) { score = s; best = t; }
  }
  return best?.id ?? null;
}
