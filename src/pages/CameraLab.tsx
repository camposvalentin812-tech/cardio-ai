import { useRef, useState } from 'react';
import CameraStage, { type FrameInfo } from '../components/CameraStage';
import { store, useStore } from '../storage/store';
import { LM, angle, angleFromDown, shoulderTilt, torsoLean, type Body } from '../vision/geometry';
import type { View } from '../types';

function analyse(b: Body, view: View): [string, string][] {
  const a = (x: number) => `${Math.round(x)}°`;
  const common: [string, string][] = [
    ['Rodilla izq. / der.', `${a(angle(b[LM.hipL], b[LM.kneeL], b[LM.ankleL]))} / ${a(angle(b[LM.hipR], b[LM.kneeR], b[LM.ankleR]))}`],
    ['Cadera izq. / der.', `${a(angle(b[LM.shoulderL], b[LM.hipL], b[LM.kneeL]))} / ${a(angle(b[LM.shoulderR], b[LM.hipR], b[LM.kneeR]))}`],
    ['Codo izq. / der.', `${a(angle(b[LM.shoulderL], b[LM.elbowL], b[LM.wristL]))} / ${a(angle(b[LM.shoulderR], b[LM.elbowR], b[LM.wristR]))}`],
    ['Elevación brazo izq. / der.', `${a(angleFromDown(b[LM.shoulderL], b[LM.elbowL]))} / ${a(angleFromDown(b[LM.shoulderR], b[LM.elbowR]))}`],
  ];
  if (view === 'front') {
    const sw = Math.abs(b[LM.shoulderL].x - b[LM.shoulderR].x);
    const feet = Math.abs(b[LM.ankleL].x - b[LM.ankleR].x);
    const kneeIn = (Math.abs(b[LM.kneeL].x - b[LM.kneeR].x) / (feet || 1));
    return [
      ['Inclinación de hombros', a(shoulderTilt(b))],
      ['Inclinación lateral del tronco', a(torsoLean(b))],
      ['Separación de pies / hombros', (feet / sw).toFixed(2)],
      ['Alineación de rodillas (rodillas/pies)', kneeIn.toFixed(2) + (kneeIn < 0.75 ? ' · rodillas hacia adentro' : '')],
      ['Simetría de muñecas (dif. altura)', `${Math.round(Math.abs(b[LM.wristL].y - b[LM.wristR].y))} px`],
      ...common,
    ];
  }
  return [
    ['Inclinación del torso', a(torsoLean(b))],
    ['Ángulo de cadera (lado visible)', a(angle(b[LM.shoulderL].v > b[LM.shoulderR].v ? b[LM.shoulderL] : b[LM.shoulderR], b[LM.hipL].v > b[LM.hipR].v ? b[LM.hipL] : b[LM.hipR], b[LM.kneeL].v > b[LM.kneeR].v ? b[LM.kneeL] : b[LM.kneeR]))],
    ...common,
  ];
}

export default function CameraLab() {
  const settings = useStore(() => store.settings());
  const [on, setOn] = useState(false);
  const [view, setView] = useState<View>('front');
  const [targetId, setTargetId] = useState<number | null>(null);
  const [status, setStatus] = useState('');
  const [data, setData] = useState<{ people: { id: number; vis: number }[]; rows: [string, string][] }>({ people: [], rows: [] });
  const lastRef = useRef(0);
  const onFrame = (f: FrameInfo) => {
    if (f.now - lastRef.current < 150) return;
    lastRef.current = f.now;
    setData({
      people: f.tracks.map((t) => ({ id: t.id, vis: Math.round((t.body.reduce((s, p) => s + p.v, 0) / 33) * 100) })),
      rows: f.target ? analyse(f.target.body, view) : [],
    });
  };
  return (
    <div className="page">
      <h1>Cámara y detección corporal</h1>
      <p className="lead">Probá la detección de MediaPipe Pose Landmarker: esqueleto digital, ángulos articulares, varias personas a la vez y selección de quién entrena (tocá a la persona en la imagen).</p>
      <div className="controls">
        <button className={`btn ${on ? '' : 'primary'}`} onClick={() => setOn(!on)}>{on ? 'Apagar cámara' : 'Encender cámara'}</button>
        <div className="seg">
          <button className={view === 'front' ? 'on' : ''} onClick={() => setView('front')}>Vista frontal</button>
          <button className={view === 'side' ? 'on' : ''} onClick={() => setView('side')}>Vista lateral</button>
        </div>
        <span className="muted small">{status}</span>
      </div>
      <div className="lab-layout">
        <CameraStage settings={{ ...settings, showAngles: true }} active={on} source="camera" targetId={targetId} onTargetChange={setTargetId} onFrame={onFrame} onStatus={setStatus} />
        <aside className="card">
          <h3>Personas detectadas: {data.people.length}</h3>
          <ul className="people">{data.people.map((p) => (
            <li key={p.id}><button className={`btn small ${p.id === targetId ? 'primary' : ''}`} onClick={() => setTargetId(p.id)}>Persona {p.id}</button> visibilidad media {p.vis}%</li>
          ))}</ul>
          <h3>Análisis {view === 'front' ? 'frontal' : 'lateral'} (persona {targetId ?? '—'})</h3>
          <table className="kv"><tbody>{data.rows.map(([k, v]) => <tr key={k}><td>{k}</td><td>{v}</td></tr>)}</tbody></table>
          <p className="muted small">Hasta {settings.maxPoses} personas simultáneas (configurable). Cada una recibe un identificador estable para no mezclar articulaciones.</p>
        </aside>
      </div>
    </div>
  );
}
