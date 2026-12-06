import { useEffect, useRef, useState } from 'react';
import { PersonTracker, detectBodies, loadPoseLandmarker, pickDefault, type Track } from '../vision/poseEngine';
import { drawTracks } from '../vision/drawing';
import { bbox } from '../vision/geometry';
import { SyntheticPerformer } from '../sim/synthetic';
import type { Settings, View } from '../types';

export interface FrameInfo { tracks: Track[]; target: Track | null; now: number; W: number; H: number }
export interface DrawInfo { angles?: Record<string, number>; status?: 'ok' | 'warn' | 'bad' }

interface Props {
  settings: Settings;
  active: boolean;
  /** 'sim' reproduce la animación del instructor como si fuera una persona frente a la cámara */
  source: 'camera' | 'sim';
  sim?: { exerciseId: string; view: View; moving: boolean; soft: boolean; seated?: boolean };
  targetId: number | null;
  onTargetChange: (id: number | null) => void;
  onFrame?: (f: FrameInfo) => DrawInfo | void;
  onStatus?: (s: string) => void;
  children?: React.ReactNode;
}

export default function CameraStage(p: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const propsRef = useRef(p);
  propsRef.current = p;
  const trackerRef = useRef(new PersonTracker());
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [aspect, setAspect] = useState(4 / 3);

  useEffect(() => {
    if (!p.active) return;
    let stop = false;
    let raf = 0;
    let stream: MediaStream | null = null;
    const tracker = trackerRef.current;
    tracker.reset();
    setError(null);

    const loop = (fn: (now: number) => void) => {
      const step = () => { if (stop) return; fn(performance.now()); raf = requestAnimationFrame(step); };
      raf = requestAnimationFrame(step);
    };

    const handle = (bodies: import('../vision/geometry').Body[], now: number, W: number, H: number) => {
      const P = propsRef.current;
      tracker.update(bodies, now, W);
      const vis = tracker.visible(now);
      let targetId = P.targetId;
      if (targetId === null || !tracker.tracks.some((t) => t.id === targetId)) {
        // si la persona objetivo desaparece por más de 1,2 s, se elige otra automáticamente
        const auto = pickDefault(vis, W);
        if (auto !== targetId) { targetId = auto; P.onTargetChange(auto); }
      }
      const target = vis.find((t) => t.id === targetId) ?? null;
      const info = P.onFrame?.({ tracks: vis, target, now, W, H }) || {};
      const ctx = canvasRef.current?.getContext('2d');
      if (ctx) {
        if (canvasRef.current!.width !== W) { canvasRef.current!.width = W; canvasRef.current!.height = H; }
        if (P.settings.showSkeleton || P.source === 'sim') {
          if (P.source === 'sim') { ctx.fillStyle = '#0f172a'; }
          drawTracks(ctx, vis, { targetId, showAngles: P.settings.showAngles, angles: info.angles, mirror: P.settings.mirror, minVis: P.settings.minVisibility, status: info.status });
        } else ctx.clearRect(0, 0, W, H);
      }
    };

    if (p.source === 'sim') {
      setAspect(4 / 3);
      const W = 640, H = 480;
      let perf: SyntheticPerformer | null = null;
      let t0 = performance.now();
      let key = '';
      p.onStatus?.('Modo simulación: el instructor virtual hace de usuario.');
      loop((now) => {
        const s = propsRef.current.sim;
        if (!s) return;
        const k = `${s.exerciseId}|${s.view}|${s.soft}|${s.seated}`;
        if (k !== key) { key = k; perf = new SyntheticPerformer(s.exerciseId, s.view, { amplitude: s.soft ? 0.75 : 1, seated: s.seated }, 1.2); t0 = now; }
        if (!s.moving) t0 = now;
        const body = s.moving ? perf!.bodyAt((now - t0) / 1000) : perf!.restBody();
        handle([body], now, W, H);
      });
    } else {
      (async () => {
        try {
          setLoading(true);
          p.onStatus?.('Solicitando acceso a la cámara…');
          if (!navigator.mediaDevices?.getUserMedia) throw new Error('Este navegador no permite usar la cámara (se requiere HTTPS).');
          stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' }, audio: false });
          if (stop) return;
          const video = videoRef.current!;
          video.srcObject = stream;
          await video.play();
          setAspect(video.videoWidth / video.videoHeight || 4 / 3);
          p.onStatus?.('Cargando el modelo de MediaPipe…');
          const lm = await loadPoseLandmarker(p.settings.modelVariant, p.settings.maxPoses);
          if (stop) return;
          setLoading(false);
          p.onStatus?.('Detección activa (procesamiento local en tu dispositivo).');
          let lastVideoTime = -1;
          let lastTs = 0;
          loop((now) => {
            if (video.readyState < 2 || video.currentTime === lastVideoTime) return;
            lastVideoTime = video.currentTime;
            const ts = Math.max(now, lastTs + 1);
            lastTs = ts;
            const bodies = detectBodies(lm, video, ts);
            handle(bodies, now, video.videoWidth, video.videoHeight);
          });
        } catch (e) {
          setLoading(false);
          const msg = e instanceof Error ? e.message : String(e);
          const nice = /denied|NotAllowed/i.test(msg) ? 'Permiso de cámara denegado. Habilitalo en la configuración del navegador.' : /NotFound|device/i.test(msg) ? 'No se encontró ninguna cámara.' : msg;
          setError(nice);
          p.onStatus?.(nice);
        }
      })();
    }
    return () => {
      stop = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
      if (videoRef.current) videoRef.current.srcObject = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.active, p.source, p.settings.modelVariant, p.settings.maxPoses]);

  /** Tocar a una persona la selecciona como la que entrena. */
  const onClick = (e: React.MouseEvent) => {
    const c = canvasRef.current;
    if (!c) return;
    const r = c.getBoundingClientRect();
    let fx = (e.clientX - r.left) / r.width;
    if (p.settings.mirror) fx = 1 - fx;
    const x = fx * c.width, y = ((e.clientY - r.top) / r.height) * c.height;
    let best: number | null = null, bd = Infinity;
    for (const t of trackerRef.current.tracks) {
      const bb = bbox(t.body);
      const inside = x >= bb.x0 - 40 && x <= bb.x1 + 40 && y >= bb.y0 - 80 && y <= bb.y1 + 40;
      const d = Math.hypot(bb.cx - x, bb.cy - y);
      if (inside && d < bd) { bd = d; best = t.id; }
    }
    if (best !== null) p.onTargetChange(best);
  };

  const mirror = p.settings.mirror ? 'mirror' : '';
  return (
    <div className="stage" style={{ aspectRatio: String(aspect), maxWidth: `calc(72vh * ${aspect})` }}>
      <video ref={videoRef} className={`stage-video ${mirror}`} playsInline muted style={{ display: p.source === 'sim' ? 'none' : 'block' }} />
      {p.source === 'sim' && <div className="stage-sim-bg" />}
      <canvas ref={canvasRef} className={`stage-canvas ${mirror}`} onClick={onClick} />
      {loading && <div className="stage-msg">Iniciando cámara y modelo de detección…</div>}
      {error && <div className="stage-msg error">{error}</div>}
      {!p.active && <div className="stage-msg">Cámara apagada</div>}
      {p.children}
    </div>
  );
}
