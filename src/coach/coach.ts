import type { CounterFrame } from '../recognition/counter';
import { COMMON_MESSAGES, RECOGNIZERS, messageFor } from '../recognition/recognizers';
import { numberWord, voice } from './voice';

export type CoachTone = 'good' | 'warn' | 'info' | 'bad';
export interface CoachMessage { text: string; tone: CoachTone; at: number }

const PAUSE_MESSAGES: Record<string, string> = {
  visibility: 'No pude detectar correctamente tu postura. Acomodate frente a la cámara para que se vea todo el cuerpo.',
  ...COMMON_MESSAGES,
};

/**
 * Profesor digital: interpreta los datos de MediaPipe procesados por el reconocedor
 * y decide qué decir. Solo comenta lo que la cámara permite comprobar.
 */
export class DigitalCoach {
  errors: Record<string, number> = {};
  log: CoachMessage[] = [];
  pausedMs = 0;
  private issueSince = new Map<string, number>();
  private streak = 0;
  private lastPraise = 0;
  private wasPaused = false;
  private pauseStart = 0;
  private lastPauseMsg = 0;

  constructor(public exId: string, private onMessage: (m: CoachMessage) => void) {}

  private emit(text: string, tone: CoachTone, speak?: { priority: 1 | 2 | 3; key: string; cooldown?: number; spoken?: string }) {
    const m = { text, tone, at: Date.now() };
    if (speak) voice.say(speak.spoken ?? text, speak.priority, speak.key, speak.cooldown);
    this.log.push(m);
    if (this.log.length > 200) this.log.shift();
    this.onMessage(m);
  }

  start(reps = 10) { this.emit(`¡Comenzamos! Son ${reps} repeticiones, a tu ritmo.`, 'info', { priority: 3, key: 'start', spoken: `¡Comenzamos! Son ${reps} repeticiones.` }); }

  finish(correct: number) {
    this.emit(`Actividad finalizada: ${correct} repeticiones correctas. ¡Buen trabajo!`, 'good', { priority: 3, key: 'end', spoken: `Actividad finalizada. ${correct} repeticiones correctas. ¡Buen trabajo!` });
  }

  update(f: CounterFrame, now: number) {
    // Pausas por detección no confiable
    if (f.status === 'paused') {
      if (!this.wasPaused) { this.wasPaused = true; this.pauseStart = now; }
      if (now - this.lastPauseMsg > 5000) {
        this.lastPauseMsg = now;
        const msg = PAUSE_MESSAGES[f.pauseKey ?? 'visibility'] ?? PAUSE_MESSAGES.visibility;
        this.emit(`Conteo en pausa. ${msg}`, 'bad', { priority: 2, key: `pause-${f.pauseKey}`, cooldown: 7000, spoken: msg });
      }
      return;
    }
    if (this.wasPaused) {
      this.wasPaused = false;
      this.pausedMs += now - this.pauseStart;
      this.emit('Te veo de nuevo. Continuamos.', 'info', { priority: 2, key: 'resume', cooldown: 4000 });
    }

    if (f.event) {
      if (f.event.valid) {
        this.streak++;
        const n = f.correct;
        const praise = n % 5 === 0;
        this.emit(praise ? `¡${n}! Muy bien, repetición completada.` : `${n} · Repetición completada.`, 'good', {
          priority: 3, key: 'count', spoken: praise ? `¡${numberWord(n)}! ¡Muy bien!` : numberWord(n),
        });
      } else {
        this.streak = 0;
        const reason = f.event.reasons.find((r) => r !== 'timeout') ?? f.event.reasons[0] ?? 'amplitude';
        const msg = messageFor(this.exId, reason);
        this.errors[msg] = (this.errors[msg] ?? 0) + 1;
        this.emit(`Repetición no válida. ${msg}`, 'warn', { priority: 2, key: `err-${reason}`, cooldown: 5000, spoken: msg });
      }
    }

    // Consejos de técnica sostenidos (más de 1,2 s) durante el movimiento
    const active = new Set<string>();
    for (const i of f.issues) {
      if (i.severity === 'pause') continue;
      active.add(i.key);
      if (!this.issueSince.has(i.key)) this.issueSince.set(i.key, now);
      if (now - this.issueSince.get(i.key)! > 1200) {
        const msg = messageFor(this.exId, i.key);
        this.errors[msg] = (this.errors[msg] ?? 0) + 1;
        this.emit(msg, 'warn', { priority: 1, key: `tip-${i.key}`, cooldown: 9000 });
        this.issueSince.set(i.key, now + 8000); // evita repetir el texto en pantalla en cada cuadro
      }
    }
    for (const k of [...this.issueSince.keys()]) if (!active.has(k)) this.issueSince.delete(k);

    // Refuerzo positivo ocasional
    if (this.streak >= 4 && now - this.lastPraise > 15000 && f.issues.length === 0) {
      this.lastPraise = now;
      this.streak = 0;
      const p = RECOGNIZERS[this.exId].praise;
      this.emit(p[Math.floor(Math.random() * p.length)], 'good', { priority: 1, key: 'praise', cooldown: 15000 });
    }
  }

  /** Observaciones para el registro de la sesión (sin métricas inventadas). */
  observations(correct: number, incorrect: number, activeSec: number): string[] {
    const obs: string[] = [];
    const total = correct + incorrect;
    if (total === 0) obs.push('No se registraron repeticiones completas en esta sesión.');
    else {
      const pct = Math.round((correct / total) * 100);
      obs.push(`${pct}% de las repeticiones detectadas cumplieron los criterios técnicos.`);
      if (pct >= 85) obs.push('Muy buena técnica general. Mantené ese control del movimiento.');
      else if (pct >= 60) obs.push('Buena base: revisá los errores más frecuentes para mejorar la técnica.');
      else obs.push('Muchas repeticiones no cumplieron los criterios. Mirá de nuevo la demostración del instructor y probá la versión suave.');
    }
    const top = Object.entries(this.errors).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1])[0];
    if (top) obs.push(`Corrección más frecuente: “${top[0]}” (${top[1]} veces).`);
    if (this.pausedMs > 3000) obs.push(`El conteo estuvo en pausa ${Math.round(this.pausedMs / 1000)} s porque la cámara no te detectaba con confianza.`);
    if (activeSec > 0 && correct > 0) obs.push(`Ritmo medio: una repetición correcta cada ${(activeSec / correct).toFixed(1)} s.`);
    return obs;
  }
}
