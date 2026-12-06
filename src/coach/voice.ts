/**
 * Entrenador con voz (Web Speech API).
 * Cola con prioridades: el conteo siempre tiene prioridad, los mensajes no se
 * superponen y cada mensaje tiene un tiempo mínimo antes de repetirse.
 */
export type Priority = 1 | 2 | 3; // 1 consejo, 2 corrección, 3 conteo / anuncio

interface Item { text: string; priority: Priority; key: string }

class VoiceCoach {
  enabled = true;
  volume = 1;
  rate = 1;
  voiceURI: string | null = null;
  private current: Item | null = null;
  private pending: Item | null = null;
  private lastSaid = new Map<string, number>();

  get supported() { return typeof window !== 'undefined' && 'speechSynthesis' in window; }

  voices(): SpeechSynthesisVoice[] {
    if (!this.supported) return [];
    return speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('es'));
  }

  private pickVoice() {
    const vs = this.voices();
    return vs.find((v) => v.voiceURI === this.voiceURI)
      ?? vs.find((v) => /es-(AR|UY)/i.test(v.lang))
      ?? vs.find((v) => /es-(MX|US|419)/i.test(v.lang))
      ?? vs[0];
  }

  /** Devuelve true si el mensaje fue aceptado. */
  say(text: string, priority: Priority = 1, key = text, cooldownMs = 6000): boolean {
    if (!this.enabled || !this.supported) return false;
    const now = Date.now();
    const last = this.lastSaid.get(key) ?? 0;
    if (priority < 3 && now - last < cooldownMs) return false;
    const item = { text, priority, key };
    if (this.current) {
      if (priority === 3 || priority > this.current.priority) {
        // el conteo interrumpe consejos; un número nuevo reemplaza al anterior
        this.pending = null;
        speechSynthesis.cancel();
        this.current = null;
      } else {
        if (!this.pending || priority >= this.pending.priority) this.pending = item;
        return true;
      }
    }
    this.lastSaid.set(key, now);
    this.speak(item);
    return true;
  }

  private speak(item: Item) {
    const u = new SpeechSynthesisUtterance(item.text);
    u.lang = 'es-AR';
    const v = this.pickVoice();
    if (v) { u.voice = v; u.lang = v.lang; }
    u.volume = this.volume;
    u.rate = this.rate;
    this.current = item;
    const done = () => {
      if (this.current !== item) return;
      this.current = null;
      const next = this.pending;
      this.pending = null;
      if (next) { this.lastSaid.set(next.key, Date.now()); this.speak(next); }
    };
    u.onend = done;
    u.onerror = done;
    speechSynthesis.speak(u);
  }

  stop() {
    this.pending = null;
    this.current = null;
    if (this.supported) speechSynthesis.cancel();
  }
}

export const voice = new VoiceCoach();

const NUMS = ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte'];
export const numberWord = (n: number) => NUMS[n] ?? String(n);
