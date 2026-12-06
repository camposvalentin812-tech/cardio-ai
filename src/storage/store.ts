import { useEffect, useState } from 'react';
import type { HealthProfile, SessionRecord, Settings } from '../types';

/**
 * Almacenamiento local (localStorage): los registros quedan en el dispositivo del usuario.
 * No se envían imágenes, videos ni datos a servidores externos.
 */
const K = { sessions: 'cardioai.sessions.v1', settings: 'cardioai.settings.v1', health: 'cardioai.health.v1' };

export const DEFAULT_SETTINGS: Settings = {
  voiceEnabled: true, volume: 1, rate: 1, voiceURI: null, modelVariant: 'lite', maxPoses: 3,
  showSkeleton: true, showAngles: true, mirror: true, strictness: 'normal', minVisibility: 0.5,
};
export const DEFAULT_HEALTH: HealthProfile = { accepted: false, acceptedAt: null, heartCondition: false, professionalAuthorization: false, otherConditions: false };

function read<T>(k: string, def: T): T {
  try { const v = localStorage.getItem(k); return v ? { ...def, ...JSON.parse(v) } : def; } catch { return def; }
}
function readArr<T>(k: string): T[] {
  try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : []; } catch { return []; }
}

type Listener = () => void;
const listeners = new Set<Listener>();
const notify = () => listeners.forEach((l) => l());

export const store = {
  sessions: () => readArr<SessionRecord>(K.sessions),
  addSession(s: SessionRecord) { localStorage.setItem(K.sessions, JSON.stringify([s, ...this.sessions()])); notify(); },
  deleteSession(id: string) { localStorage.setItem(K.sessions, JSON.stringify(this.sessions().filter((s) => s.id !== id))); notify(); },
  clearSessions() { localStorage.removeItem(K.sessions); notify(); },
  settings: () => read(K.settings, DEFAULT_SETTINGS),
  setSettings(p: Partial<Settings>) { localStorage.setItem(K.settings, JSON.stringify({ ...this.settings(), ...p })); notify(); },
  health: () => read(K.health, DEFAULT_HEALTH),
  setHealth(h: HealthProfile) { localStorage.setItem(K.health, JSON.stringify(h)); notify(); },
  resetAll() { Object.values(K).forEach((k) => localStorage.removeItem(k)); notify(); },
};

export function useStore<T>(sel: () => T): T {
  const [v, setV] = useState(sel);
  useEffect(() => {
    const l = () => setV(sel());
    listeners.add(l);
    return () => { listeners.delete(l); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return v;
}

export function exportCSV(rows: SessionRecord[]): string {
  const head = ['fecha', 'ejercicio', 'vista', 'tiempo_activo_s', 'correctas', 'incorrectas', 'intentos', 'objetivo', 'version_suave', 'errores_frecuentes', 'observaciones'];
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = rows.map((r) => [
    r.date, r.exerciseName, r.view, r.activeSeconds, r.correctReps, r.incorrectReps, r.totalAttempts, r.targetReps ?? '', r.softMode ? 'sí' : 'no',
    Object.entries(r.errors).map(([k, n]) => `${k} (${n})`).join(' | '), r.observations.join(' | '),
  ].map(esc).join(','));
  return [head.join(','), ...lines].join('\n');
}

export function download(name: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
