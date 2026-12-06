import { CONNECTIONS, LM, type Body } from './geometry';
import type { Track } from './poseEngine';

export interface DrawOpts { targetId: number | null; showAngles: boolean; angles?: Record<string, number>; mirror: boolean; minVis: number; status?: 'ok' | 'warn' | 'bad' }

const ANGLE_AT: Record<string, number> = {
  'Rodilla izq.': LM.kneeL, 'Rodilla der.': LM.kneeR, 'Cadera izq.': LM.hipL, 'Cadera der.': LM.hipR,
  'Hombro izq.': LM.shoulderL, 'Hombro der.': LM.shoulderR, 'Codo izq.': LM.elbowL, 'Codo der.': LM.elbowR,
};

function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, mirror: boolean) {
  ctx.save();
  ctx.translate(x, y);
  if (mirror) ctx.scale(-1, 1);
  ctx.fillText(s, 0, 0);
  ctx.restore();
}

/** Dibuja el esqueleto digital de cada persona. La persona objetivo se resalta. */
export function drawTracks(ctx: CanvasRenderingContext2D, tracks: Track[], o: DrawOpts) {
  const W = ctx.canvas.width;
  ctx.clearRect(0, 0, W, ctx.canvas.height);
  const scale = Math.max(1, W / 640);
  for (const t of tracks) {
    const isTarget = t.id === o.targetId;
    const b: Body = t.body;
    const col = isTarget ? (o.status === 'bad' ? '#f87171' : o.status === 'warn' ? '#fbbf24' : '#34d399') : t.color;
    ctx.globalAlpha = isTarget || o.targetId === null ? 1 : 0.45;
    ctx.lineWidth = (isTarget ? 5 : 3) * scale;
    ctx.strokeStyle = col;
    ctx.lineCap = 'round';
    for (const [a, c] of CONNECTIONS) {
      if (b[a].v < o.minVis || b[c].v < o.minVis) continue;
      ctx.beginPath(); ctx.moveTo(b[a].x, b[a].y); ctx.lineTo(b[c].x, b[c].y); ctx.stroke();
    }
    for (let i = 0; i < 33; i++) {
      if (i > 0 && i < 11) continue;
      if (i >= 17 && i <= 22) continue;
      const p = b[i];
      if (p.v < o.minVis) continue;
      ctx.beginPath();
      ctx.fillStyle = '#ffffff';
      ctx.arc(p.x, p.y, (isTarget ? 5 : 3.5) * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = col; ctx.lineWidth = 2 * scale; ctx.stroke();
    }
    // etiqueta de persona
    const head = b[LM.nose];
    ctx.font = `${Math.round(14 * scale)}px system-ui, sans-serif`;
    ctx.fillStyle = col;
    ctx.textAlign = 'center';
    text(ctx, isTarget ? `Persona ${t.id} · entrenando` : `Persona ${t.id}`, head.x, head.y - 40 * scale, o.mirror);
    if (isTarget && o.showAngles && o.angles) {
      ctx.font = `bold ${Math.round(13 * scale)}px system-ui, sans-serif`;
      for (const [k, v] of Object.entries(o.angles)) {
        const idx = ANGLE_AT[k];
        if (idx === undefined || b[idx].v < o.minVis) continue;
        ctx.fillStyle = 'rgba(15,23,42,0.75)';
        const x = b[idx].x + (o.mirror ? -1 : 1) * 0, y = b[idx].y - 12 * scale;
        ctx.save(); ctx.translate(x, y); if (o.mirror) ctx.scale(-1, 1);
        ctx.fillRect(-24 * scale, -13 * scale, 48 * scale, 17 * scale);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillText(`${Math.round(v)}°`, 0, 0);
        ctx.restore();
      }
    }
  }
  ctx.globalAlpha = 1;
}
