import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { CATEGORY_LABEL, getExercise } from '../data/exercises';
import { hasSeatedVariant } from '../instructor/clips';
import type { InstructorState } from '../instructor/InstructorViewer';
import { voice } from '../coach/voice';
import { POSTURE_LABEL, VIEW_LABEL } from '../components/ExerciseCard';
import type { View } from '../types';

const InstructorViewer = lazy(() => import('../instructor/InstructorViewer'));

const STAGE_LABEL = { inicial: 'Posición inicial', demostracion: 'Demostración', final: 'Posición final' };

export default function Demo({ id }: { id?: string }) {
  const ex = id ? getExercise(id) : undefined;
  const [view, setView] = useState<View>('front');
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [soft, setSoft] = useState(false);
  const [seated, setSeated] = useState(false);
  const [loop, setLoop] = useState(true);
  const [narrate, setNarrate] = useState(false);
  const [restart, setRestart] = useState(0);
  const [st, setSt] = useState<InstructorState>({ stage: 'inicial', caption: '', progress: 0, cycle: 0 });
  const lastCap = useRef('');

  useEffect(() => { setRestart((r) => r + 1); setPlaying(true); setSoft(false); setSeated(false); }, [id]);
  useEffect(() => () => voice.stop(), []);

  if (!ex) return <div className="page"><h1>Ejercicio no encontrado</h1><a href="#/demostraciones">Volver</a></div>;

  const onState = (s: InstructorState) => {
    setSt(s);
    if (narrate && s.caption && s.caption !== lastCap.current) voice.say(s.caption, 1, `demo-${s.caption}`, 0);
    lastCap.current = s.caption;
  };

  return (
    <div className="page demo-page">
      <a className="back" href="#/demostraciones">← Todas las demostraciones</a>
      <h1>{ex.number}. {ex.name}</h1>
      <div className="tags">
        <span className={`tag cat-${ex.category}`}>{CATEGORY_LABEL[ex.category]}</span>
        <span className="tag">Impacto: {ex.impact}</span>
        <span className="tag">{POSTURE_LABEL[ex.posture]}</span>
      </div>
      <div className="demo-layout">
        <div className="demo-stage">
          <div className="instructor-wrap">
            <Suspense fallback={<div className="instructor-canvas" />}>
              <InstructorViewer exerciseId={ex.id} view={view} playing={playing} speed={speed} soft={soft} seated={seated} loop={loop} restartKey={restart} onState={onState} onEnded={() => setPlaying(false)} />
            </Suspense>
            <div className="stage-badge">{STAGE_LABEL[st.stage]}{st.stage === 'demostracion' ? ` · ciclo ${st.cycle + 1}` : ''}{soft ? ' · versión suave' : ''}</div>
            <div className="subtitle" aria-live="polite">{st.caption}</div>
            <div className="demo-progress"><div style={{ width: `${Math.round(st.progress * 100)}%` }} /></div>
          </div>
          <div className="controls">
            <button className="btn" onClick={() => setPlaying(!playing)}>{playing ? '❚❚ Pausar' : '▶ Reproducir'}</button>
            <button className="btn" onClick={() => { setRestart(restart + 1); setPlaying(true); }}>↺ Repetir</button>
            <div className="seg">
              <button className={view === 'front' ? 'on' : ''} onClick={() => setView('front')}>Frente</button>
              <button className={view === 'side' ? 'on' : ''} onClick={() => setView('side')}>Costado</button>
            </div>
            <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} aria-label="Velocidad">
              <option value={0.5}>0.5×</option><option value={0.75}>0.75×</option><option value={1}>1×</option>
            </select>
            <label className="check inline"><input type="checkbox" checked={soft} onChange={(e) => setSoft(e.target.checked)} /> Versión suave</label>
            {hasSeatedVariant(ex.id) && <label className="check inline"><input type="checkbox" checked={seated} onChange={(e) => setSeated(e.target.checked)} /> Sentado</label>}
            <label className="check inline"><input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} /> Repetir en bucle</label>
            <label className="check inline"><input type="checkbox" checked={narrate} onChange={(e) => { setNarrate(e.target.checked); if (!e.target.checked) voice.stop(); }} /> Narración por voz</label>
          </div>
          <p className="muted small">Arrastrá sobre el instructor para girar la cámara 360°. Rueda o pellizco para acercar.</p>
          <a className="btn primary big start-btn" href={`#/entrenar/${ex.id}`}>COMENZAR EJERCICIO</a>
        </div>
        <div className="demo-info">
          <section><h3>Cómo se hace</h3><ol>{ex.steps.map((s) => <li key={s}>{s}</li>)}</ol></section>
          <section><h3>Indicaciones de postura</h3><ul>{ex.postureTips.map((s) => <li key={s}>{s}</li>)}</ul></section>
          <section><h3>Errores frecuentes</h3><ul className="errors">{ex.commonErrors.map((s) => <li key={s}>{s}</li>)}</ul></section>
          <section className="two">
            <div><h3>Músculos</h3><ul>{ex.muscles.map((s) => <li key={s}>{s}</li>)}</ul></div>
            <div><h3>Articulaciones</h3><ul>{ex.joints.map((s) => <li key={s}>{s}</li>)}</ul></div>
          </section>
          <section><h3>Versión suave / adaptada</h3><p>{ex.softVersion}</p></section>
          <section><h3>Detección por cámara</h3>
            <p>{ex.repDefinition}</p>
            <p>Vistas disponibles: {ex.views.map((v) => VIEW_LABEL[v]).join(' y ')} (recomendada: {VIEW_LABEL[ex.recommendedView]}).</p>
            {ex.detectionNotes && <p className="muted">{ex.detectionNotes}</p>}
          </section>
        </div>
      </div>
    </div>
  );
}
