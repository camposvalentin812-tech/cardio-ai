import { useEffect, useState } from 'react';
import { store, useStore } from '../storage/store';
import { voice } from '../coach/voice';
import { HealthGate } from '../components/Safety';

export default function SettingsPage() {
  const s = useStore(() => store.settings());
  const health = useStore(() => store.health());
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [editHealth, setEditHealth] = useState(false);
  useEffect(() => {
    const load = () => setVoices(voice.voices());
    load();
    if (voice.supported) speechSynthesis.addEventListener('voiceschanged', load);
    return () => { if (voice.supported) speechSynthesis.removeEventListener('voiceschanged', load); };
  }, []);
  return (
    <div className="page settings">
      <h1>Configuración</h1>
      <section className="card">
        <h3>Voz del entrenador</h3>
        <label className="check"><input type="checkbox" checked={s.voiceEnabled} onChange={(e) => store.setSettings({ voiceEnabled: e.target.checked })} /> Activar voz</label>
        <label className="vol">Volumen <input type="range" min={0} max={1} step={0.1} value={s.volume} onChange={(e) => store.setSettings({ volume: Number(e.target.value) })} /> {Math.round(s.volume * 100)}%</label>
        <label className="vol">Velocidad <input type="range" min={0.7} max={1.3} step={0.05} value={s.rate} onChange={(e) => store.setSettings({ rate: Number(e.target.value) })} /> {s.rate.toFixed(2)}×</label>
        <label>Voz <select value={s.voiceURI ?? ''} onChange={(e) => store.setSettings({ voiceURI: e.target.value || null })}>
          <option value="">Automática (español)</option>
          {voices.map((v) => <option key={v.voiceURI} value={v.voiceURI}>{v.name} ({v.lang})</option>)}
        </select></label>
        <button className="btn small" onClick={() => voice.say('Hola, soy tu entrenador. ¡Vamos!', 3, 'test')}>Probar voz</button>
      </section>
      <section className="card">
        <h3>Detección corporal</h3>
        <label>Modelo <select value={s.modelVariant} onChange={(e) => store.setSettings({ modelVariant: e.target.value as 'lite' | 'full' })}>
          <option value="lite">Lite (más rápido, recomendado en celulares)</option>
          <option value="full">Full (más preciso)</option>
        </select></label>
        <label>Personas a detectar <select value={s.maxPoses} onChange={(e) => store.setSettings({ maxPoses: Number(e.target.value) })}>
          {[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}
        </select></label>
        <label>Exigencia técnica <select value={s.strictness} onChange={(e) => store.setSettings({ strictness: e.target.value as typeof s.strictness })}>
          <option value="suave">Suave</option><option value="normal">Normal</option><option value="estricta">Estricta</option>
        </select></label>
        <label className="vol">Confianza mínima de puntos <input type="range" min={0.3} max={0.8} step={0.05} value={s.minVisibility} onChange={(e) => store.setSettings({ minVisibility: Number(e.target.value) })} /> {Math.round(s.minVisibility * 100)}%</label>
        <label className="check"><input type="checkbox" checked={s.showSkeleton} onChange={(e) => store.setSettings({ showSkeleton: e.target.checked })} /> Mostrar esqueleto digital</label>
        <label className="check"><input type="checkbox" checked={s.showAngles} onChange={(e) => store.setSettings({ showAngles: e.target.checked })} /> Mostrar ángulos articulares</label>
        <label className="check"><input type="checkbox" checked={s.mirror} onChange={(e) => store.setSettings({ mirror: e.target.checked })} /> Imagen en espejo</label>
      </section>
      <section className="card">
        <h3>Salud y seguridad</h3>
        <p>Declaración aceptada: {health.accepted ? `sí (${new Date(health.acceptedAt!).toLocaleDateString('es-AR')})` : 'no'}{health.heartCondition ? ` · condición cardíaca declarada · autorización profesional: ${health.professionalAuthorization ? 'sí' : 'no'}` : ''}</p>
        {editHealth ? <HealthGate onDone={() => setEditHealth(false)} /> : <button className="btn small" onClick={() => setEditHealth(true)}>Revisar declaración</button>}
      </section>
      <section className="card">
        <h3>Datos</h3>
        <p className="muted">Todo se guarda en este navegador. Las imágenes de la cámara nunca se guardan ni se envían.</p>
        <button className="btn small danger" onClick={() => { if (confirm('¿Borrar todo el historial? No se puede deshacer.')) store.clearSessions(); }}>Borrar historial</button>{' '}
        <button className="btn small danger" onClick={() => { if (confirm('¿Restablecer toda la app (historial, configuración y declaración de salud)?')) store.resetAll(); }}>Restablecer todo</button>
      </section>
    </div>
  );
}
