import { useEffect, useRef, useState } from 'react';
import CameraStage, { type FrameInfo, type DrawInfo } from '../components/CameraStage';
import { canTrain, HealthGate, StopModal } from '../components/Safety';
import { VIEW_LABEL } from '../components/ExerciseCard';
import { getExercise } from '../data/exercises';
import { calibrate } from '../recognition/calibration';
import { RepCounter, type CounterFrame } from '../recognition/counter';
import { messageFor, requiredLandmarks } from '../recognition/recognizers';
import { DigitalCoach, type CoachMessage } from '../coach/coach';
import { voice } from '../coach/voice';
import { store, useStore } from '../storage/store';
import type { Body } from '../vision/geometry';
import type { SessionRecord, View } from '../types';

type Phase = 'setup' | 'calibrating' | 'running' | 'finished';

const CAL_FRAMES = 50;
/** Sesión diaria: 10 repeticiones correctas por ejercicio. */
export const REPS_PER_SESSION = 10;

export default function Training({ id }: { id: string }) {
  const ex = getExercise(id);
  const settings = useStore(() => store.settings());
  const health = useStore(() => store.health());
  const [phase, setPhase] = useState<Phase>('setup');
  const [view, setView] = useState<View>(ex?.recommendedView ?? 'front');
  const target = REPS_PER_SESSION;
  const [soft, setSoft] = useState(false);
  const [source, setSource] = useState<'camera' | 'sim'>('camera');
  const [consent, setConsent] = useState(false);
  const [targetId, setTargetId] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [stopModal, setStopModal] = useState(false);
  const [camStatus, setCamStatus] = useState('');
  const [calMsg, setCalMsg] = useState('');
  const [calProgress, setCalProgress] = useState(0);
  const [ui, setUi] = useState<{ frame: CounterFrame | null; people: number }>({ frame: null, people: 0 });
  const [messages, setMessages] = useState<CoachMessage[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const [result, setResult] = useState<SessionRecord | null>(null);
  const [simMoving, setSimMoving] = useState(false);

  const counterRef = useRef<RepCounter | null>(null);
  const coachRef = useRef<DigitalCoach | null>(null);
  const calFramesRef = useRef<Body[]>([]);
  const lastUiRef = useRef(0);
  const activeMsRef = useRef(0);
  const lastTickRef = useRef<number | null>(null);
  const phaseRef = useRef(phase); phaseRef.current = phase;
  const pausedRef = useRef(paused); pausedRef.current = paused;
  const savedRef = useRef(false);

  useEffect(() => () => voice.stop(), []);
  // Esc = detener de inmediato
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && (phaseRef.current === 'running' || phaseRef.current === 'calibrating')) emergencyStop(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  if (!ex) return <div className="page"><h1>Ejercicio no encontrado</h1></div>;
  if (!canTrain(health)) return <div className="page"><h1>{ex.name}</h1><HealthGate /></div>;

  const pushMsg = (m: CoachMessage) => setMessages((ms) => [m, ...ms].slice(0, 8));

  const begin = () => {
    counterRef.current = new RepCounter(ex.id, view, { strictness: settings.strictness, soft, minVisibility: settings.minVisibility });
    coachRef.current = new DigitalCoach(ex.id, pushMsg);
    calFramesRef.current = [];
    activeMsRef.current = 0;
    lastTickRef.current = null;
    savedRef.current = false;
    setMessages([]);
    setElapsed(0);
    setResult(null);
    setPaused(false);
    setSimMoving(false);
    setCalMsg(`Colocate ${ex.posture === 'seated' ? 'sentado' : ex.posture === 'standing' ? 'de pie' : 'de pie o sentado'} en la posición inicial, ${view === 'front' ? 'de frente' : 'de costado'} a la cámara, con el cuerpo completo visible. Quedate quieto.`);
    voice.say('Colocate en la posición inicial y quedate quieto unos segundos.', 2, 'cal', 0);
    setPhase('calibrating');
  };

  const finish = (completed: boolean) => {
    const c = counterRef.current, coach = coachRef.current;
    if (!c || !coach || savedRef.current) { setPhase('finished'); return; }
    savedRef.current = true;
    const activeSec = Math.round(activeMsRef.current / 1000);
    if (completed) coach.finish(c.correct);
    const rec: SessionRecord = {
      id: crypto.randomUUID?.() ?? String(Date.now()),
      exerciseId: ex.id, exerciseName: ex.name, date: new Date().toISOString(), view, activeSeconds: activeSec,
      totalAttempts: c.correct + c.incorrect, correctReps: c.correct, incorrectReps: c.incorrect,
      targetReps: target, errors: Object.fromEntries(Object.entries(coach.errors).filter(([, n]) => n > 0)),
      observations: coach.observations(c.correct, c.incorrect, activeSec), softMode: soft, completed, simulated: source === 'sim',
    };
    if (source === 'camera' || rec.totalAttempts > 0) store.addSession(rec);
    setResult(rec);
    setPhase('finished');
  };

  const emergencyStop = () => {
    voice.stop();
    finish(false);
    setStopModal(true);
  };

  /** Procesamiento de cada cuadro de la cámara. */
  const onFrame = (f: FrameInfo): DrawInfo | void => {
    const ph = phaseRef.current;
    const counter = counterRef.current;
    if (!counter) return;
    const now = f.now;

    if (ph === 'calibrating') {
      const b = f.target?.body;
      const ok = b && counter.visible(b);
      if (!ok) {
        calFramesRef.current = [];
        if (now - lastUiRef.current > 300) { lastUiRef.current = now; setCalProgress(0); setUi({ frame: null, people: f.tracks.length }); }
        return { status: 'bad' };
      }
      calFramesRef.current.push(b!);
      if (calFramesRef.current.length >= CAL_FRAMES) {
        const { cal, reason } = calibrate(calFramesRef.current, view, ex.posture);
        calFramesRef.current = [];
        if (cal) {
          counter.setCalibration(cal);
          setPhase('running');
          setSimMoving(true);
          coachRef.current?.start(target);
        } else {
          setCalMsg(reason ?? 'No se pudo calibrar.');
          voice.say(reason ?? 'No se pudo calibrar', 2, 'calfail', 5000);
        }
      }
      if (now - lastUiRef.current > 100) { lastUiRef.current = now; setCalProgress(calFramesRef.current.length / CAL_FRAMES); setUi({ frame: null, people: f.tracks.length }); }
      return { status: 'warn' };
    }

    if (ph !== 'running') return;
    if (pausedRef.current) { lastTickRef.current = null; return; }
    const fr = counter.update(f.target?.body ?? null, now);
    if (fr.status === 'ok' && lastTickRef.current !== null) activeMsRef.current += Math.min(200, now - lastTickRef.current);
    lastTickRef.current = now;
    coachRef.current?.update(fr, now);
    if (fr.event?.valid && fr.correct >= target) { pausedRef.current = true; setTimeout(() => finish(true), 600); }
    else if (fr.event?.valid && fr.correct === target - 1) voice.say('¡Última!', 1, 'last', 0);
    if (now - lastUiRef.current > 66 || fr.event) {
      lastUiRef.current = now;
      setUi({ frame: fr, people: f.tracks.length });
      setElapsed(activeMsRef.current);
    }
    const bad = fr.status === 'paused';
    const warn = fr.issues.some((i) => i.severity !== 'pause');
    return { angles: settings.showAngles ? fr.angles : undefined, status: bad ? 'bad' : warn ? 'warn' : 'ok' };
  };

  const fr = ui.frame;
  const progress = phase === 'running' ? Math.round((fr?.progress ?? 0) * 100) : 0;
  const technique = !fr ? { t: 'Esperando…', c: 'idle' }
    : fr.status === 'paused' ? { t: 'Conteo en pausa', c: 'bad' }
    : fr.issues.some((i) => i.severity === 'invalid') ? { t: 'Corregir técnica', c: 'warn' }
    : fr.issues.some((i) => i.severity === 'tip') ? { t: 'Atención a la postura', c: 'warn' }
    : { t: 'Técnica correcta', c: 'good' };
  const tip = fr?.issues.find((i) => i.severity !== 'pause');
  const mmss = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
  const cameraOn = phase === 'calibrating' || phase === 'running';

  return (
    <div className="page train-page">
      <div className="train-head">
        <div>
          <a className="back" href="#/entrenar">← Ejercicios</a>
          <h1>{ex.name}</h1>
        </div>
        <a className="btn small" href={`#/demo/${ex.id}`}>Ver instructor</a>
      </div>

      {phase === 'setup' && (
        <div className="card setup">
          <h2>Preparación</h2>
          <div className="setup-grid">
            <div>
              <h4>Vista de la cámara</h4>
              <div className="seg">
                {(['front', 'side'] as View[]).map((v) => (
                  <button key={v} disabled={!ex.views.includes(v)} className={view === v ? 'on' : ''} onClick={() => setView(v)}>
                    {VIEW_LABEL[v]}{ex.recommendedView === v ? ' (recomendada)' : ''}
                  </button>
                ))}
              </div>
              {ex.detectionNotes && <p className="muted small">{ex.detectionNotes}</p>}
            </div>
            <div>
              <h4>Repeticiones</h4>
              <p className="big-num">{target}</p>
              <p className="muted small">Sesión diaria de {target} repeticiones correctas. Podés finalizar antes si lo necesitás.</p>
            </div>
            <div>
              <h4>Versión</h4>
              <label className="check"><input type="checkbox" checked={soft} onChange={(e) => setSoft(e.target.checked)} /> Versión suave (menor amplitud exigida)</label>
              <p className="muted small">{ex.softVersion}</p>
            </div>
            <div>
              <h4>Fuente</h4>
              <div className="seg">
                <button className={source === 'camera' ? 'on' : ''} onClick={() => setSource('camera')}>Mi cámara</button>
                <button className={source === 'sim' ? 'on' : ''} onClick={() => setSource('sim')}>Simulación</button>
              </div>
              <p className="muted small">La simulación usa al instructor virtual como si fuera una persona, para probar el sistema sin cámara.</p>
            </div>
          </div>
          <ul className="checklist">
            <li>Despejá el espacio a tu alrededor y usá calzado cómodo.</li>
            <li>Ubicá la cámara a 2–3 m, a la altura de la cintura, con buena luz.</li>
            <li>{ex.posture === 'seated' ? 'Usá una silla firme, sin ruedas y apoyada contra una pared.' : 'Tené cerca una silla o pared por si necesitás apoyo.'}</li>
            <li>Podés detener en cualquier momento con <b>⛔ Detener</b> o la tecla <kbd>Esc</kbd>.</li>
          </ul>
          {source === 'camera' && (
            <label className="check strong"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> Autorizo usar la cámara. Entiendo que el video se analiza solo en este dispositivo y no se envía ni se guarda.</label>
          )}
          <button className="btn primary big" disabled={source === 'camera' && !consent} onClick={begin}>Iniciar cámara y calibrar</button>
        </div>
      )}

      {(cameraOn || phase === 'finished') && (
        <div className="train-layout">
          <div className="train-main">
            <div className="hud-top">
              <div className="hud-ex">{ex.name} · {VIEW_LABEL[view]}{soft ? ' · suave' : ''}</div>
              <div className="hud-time">⏱ {mmss(elapsed)}</div>
            </div>
            <div className="stage-row">
              <CameraStage
                settings={settings} active={cameraOn} source={source}
                sim={{ exerciseId: ex.id, view, moving: simMoving && !paused, soft }}
                targetId={targetId} onTargetChange={setTargetId} onFrame={onFrame} onStatus={setCamStatus}
              >
                {phase === 'calibrating' && (
                  <div className="overlay-cal">
                    <h3>Calibración</h3>
                    <p>{calMsg}</p>
                    <div className="cal-bar"><div style={{ width: `${calProgress * 100}%` }} /></div>
                  </div>
                )}
                {phase === 'running' && paused && <div className="overlay-cal"><h3>En pausa</h3><p>Tomate el tiempo que necesites.</p></div>}
                {phase === 'running' && fr?.status === 'paused' && !paused && (
                  <div className="overlay-warn">{fr.pauseKey === 'visibility' ? 'No pude detectar correctamente tu postura. Acomodate frente a la cámara.' : messageFor(ex.id, fr.pauseKey ?? '')}</div>
                )}
              </CameraStage>
              <div className="vbar" aria-label={`Progreso de la repetición ${progress}%`}>
                <div className="vbar-pct">{progress}%</div>
                <div className="vbar-track"><div className={`vbar-fill ${progress >= 100 ? 'full' : ''}`} style={{ height: `${progress}%` }} /></div>
                <div className="vbar-label">Rep.</div>
              </div>
            </div>
            <p className="muted small">{camStatus} {ui.people > 1 ? `· ${ui.people} personas detectadas: tocá a la persona que entrena para seleccionarla.` : ''}</p>
          </div>

          <aside className="train-side">
            <div className="rep-box">
              <div className="rep-count">{fr?.correct ?? result?.correctReps ?? 0}<small>/{target}</small></div>
              <div className="rep-label">repeticiones correctas</div>
              <div className="rep-sub">Incorrectas detectadas: {fr?.incorrect ?? result?.incorrectReps ?? 0}</div>
            </div>
            <div className={`tech ${technique.c}`}>{technique.t}{tip ? <small>{messageFor(ex.id, tip.key)}</small> : null}</div>
            <div className="coach-box">
              <h4>✦ Profesor digital</h4>
              {messages.length === 0 ? <p className="muted">Te voy a acompañar durante el ejercicio.</p> :
                <ul>{messages.map((m) => <li key={m.at + m.text} className={m.tone}>{m.text}</li>)}</ul>}
            </div>
            {phase !== 'finished' && (
              <div className="train-controls">
                <button className="btn" disabled={phase !== 'running'} onClick={() => { setPaused(!paused); voice.say(paused ? 'Continuamos' : 'Pausa', 2, 'pausebtn', 0); }}>{paused ? '▶ Continuar' : '❚❚ Pausa'}</button>
                <button className="btn primary" onClick={() => finish(true)}>✓ Finalizar</button>
                <button className="btn" onClick={() => store.setSettings({ voiceEnabled: !settings.voiceEnabled })}>{settings.voiceEnabled ? '🔊 Voz activada' : '🔇 Voz desactivada'}</button>
                <label className="vol">Volumen <input type="range" min={0} max={1} step={0.1} value={settings.volume} onChange={(e) => store.setSettings({ volume: Number(e.target.value) })} /></label>
                {phase === 'running' && <button className="btn" onClick={() => { counterRef.current && (calFramesRef.current = []); setSimMoving(false); setPhase('calibrating'); }}>⟲ Recalibrar</button>}
                <button className="btn danger big" onClick={emergencyStop}>⛔ DETENER</button>
              </div>
            )}
          </aside>
        </div>
      )}

      {phase === 'finished' && result && (
        <div className="card summary">
          <h2>{result.completed ? 'Sesión completada' : 'Sesión detenida'}</h2>
          <div className="sum-grid">
            <div><b>{result.correctReps}</b><span>correctas</span></div>
            <div><b>{result.incorrectReps}</b><span>incorrectas</span></div>
            <div><b>{mmss(result.activeSeconds * 1000)}</b><span>tiempo activo</span></div>
          </div>
          <h4>Observaciones del profesor digital</h4>
          <ul>{result.observations.map((o) => <li key={o}>{o}</li>)}</ul>
          {Object.keys(result.errors).length > 0 && (<><h4>Errores técnicos</h4><ul>{Object.entries(result.errors).sort((a, b) => b[1] - a[1]).map(([k, n]) => <li key={k}>{k} — {n}</li>)}</ul></>)}
          {source === 'sim' && <p className="muted small">Sesión de simulación{result.totalAttempts > 0 ? ' (guardada en el historial)' : ''}.</p>}
          <div className="row">
            <button className="btn primary" onClick={() => setPhase('setup')}>Repetir ejercicio</button>
            <a className="btn" href="#/historial">Ver historial</a>
            <a className="btn" href="#/entrenar">Otro ejercicio</a>
          </div>
        </div>
      )}
      {stopModal && <StopModal onClose={() => setStopModal(false)} />}
      <p className="muted small">Puntos analizados: {requiredLandmarks(ex.id).length * 2 - (requiredLandmarks(ex.id).some(([a, b]) => a === b) ? 1 : 0)} landmarks · Repetición: {ex.repDefinition}</p>
    </div>
  );
}
