import { useState } from 'react';
import { EXERCISES } from '../data/exercises';
import { COMMON_MESSAGES, RECOGNIZERS } from '../recognition/recognizers';
import { numberWord, voice } from '../coach/voice';
import { store, useStore } from '../storage/store';

export default function CoachPage() {
  const settings = useStore(() => store.settings());
  const [ex, setEx] = useState(EXERCISES[0].id);
  const def = RECOGNIZERS[ex];
  const demo = async () => {
    const seq = ['¡Comenzamos!', 'uno', 'dos', 'tres', 'Intentá mantener el torso más estable.', `¡${numberWord(4)}! ¡Muy bien!`];
    for (const s of seq) { voice.say(s, 3, `demo${s}`); await new Promise((r) => setTimeout(r, 1300)); }
  };
  return (
    <div className="page">
      <h1>Profesor digital</h1>
      <p className="lead">El profesor digital es independiente del instructor virtual: <b>el instructor muestra</b> cómo se hace el ejercicio; <b>el profesor observa</b> tus movimientos con la cámara, cuenta las repeticiones y te corrige con voz.</p>
      <div className="grid2">
        <section className="card">
          <h3>Cómo decide qué decirte</h3>
          <ol>
            <li>MediaPipe estima 33 puntos corporales por cuadro, en tu dispositivo.</li>
            <li>Se normalizan con tu calibración (largo de torso, ancho de hombros), para adaptarse a tu cuerpo.</li>
            <li>Cada ejercicio tiene su propia señal y máquina de estados (reposo → subida → pico → regreso).</li>
            <li>Reglas específicas invalidan repeticiones (p. ej. saltar, girar, encorvarse) y generan correcciones.</li>
            <li>Solo comenta lo que la cámara puede comprobar; si la detección no es confiable, pausa el conteo.</li>
          </ol>
          <p className="muted small">Es un sistema experto basado en reglas biomecánicas: no usa servicios externos ni envía tus imágenes a ningún servidor.</p>
        </section>
        <section className="card">
          <h3>Voz del entrenador</h3>
          {!voice.supported && <p className="alert">Tu navegador no soporta síntesis de voz. Los mensajes se mostrarán en pantalla.</p>}
          <label className="check"><input type="checkbox" checked={settings.voiceEnabled} onChange={(e) => store.setSettings({ voiceEnabled: e.target.checked })} /> Voz activada</label>
          <label className="vol">Volumen <input type="range" min={0} max={1} step={0.1} value={settings.volume} onChange={(e) => store.setSettings({ volume: Number(e.target.value) })} /></label>
          <label className="vol">Velocidad <input type="range" min={0.7} max={1.3} step={0.05} value={settings.rate} onChange={(e) => store.setSettings({ rate: Number(e.target.value) })} /></label>
          <button className="btn primary" onClick={demo}>▶ Escuchar un ejemplo</button>
        </section>
      </div>
      <section className="card">
        <h3>Correcciones por ejercicio</h3>
        <select value={ex} onChange={(e) => setEx(e.target.value)}>{EXERCISES.map((e) => <option key={e.id} value={e.id}>{e.number}. {e.name}</option>)}</select>
        <div className="grid2">
          <div><h4>Correcciones específicas</h4><ul>{Object.values(def.messages).map((m) => <li key={m}>{m}</li>)}</ul></div>
          <div><h4>Refuerzos positivos</h4><ul>{def.praise.map((m) => <li key={m}>{m}</li>)}</ul>
            <h4>Avisos generales</h4><ul>{['lean', 'shoulders', 'tooFast', 'turnedFront', 'notSeated'].map((k) => <li key={k}>{COMMON_MESSAGES[k]}</li>)}<li>No pude detectar correctamente tu postura. Acomodate frente a la cámara.</li></ul></div>
        </div>
      </section>
    </div>
  );
}
