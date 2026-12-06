import { lazy, Suspense } from 'react';
import { EXERCISES } from '../data/exercises';
import { store, useStore } from '../storage/store';
import { canTrain, HealthGate } from '../components/Safety';

const InstructorViewer = lazy(() => import('../instructor/InstructorViewer'));

export default function Home() {
  const sessions = useStore(() => store.sessions());
  const health = useStore(() => store.health());
  const totalReps = sessions.reduce((s, r) => s + r.correctReps, 0);
  return (
    <div className="page">
      <section className="hero">
        <div className="hero-text">
          <h1>Tu entrenador cardiovascular <span className="accent">inteligente</span></h1>
          <p>20 ejercicios con peso corporal y con silla. Un <b>instructor virtual 3D</b> te muestra cada movimiento, la <b>visión por computadora</b> (MediaPipe) analiza tu técnica en tiempo real y un <b>profesor digital con voz</b> cuenta tus repeticiones y te corrige.</p>
          <div className="row">
            <a className="btn primary big" href="#/entrenar">Empezar a entrenar</a>
            <a className="btn big" href="#/demostraciones">Ver demostraciones</a>
          </div>
          <div className="stats-mini">
            <div><b>{EXERCISES.length}</b><span>ejercicios</span></div>
            <div><b>{sessions.length}</b><span>sesiones</span></div>
            <div><b>{totalReps}</b><span>reps correctas</span></div>
          </div>
        </div>
        <div className="hero-3d">
          <Suspense fallback={<div className="instructor-canvas" />}>
            <InstructorViewer exerciseId="marcha-lugar" view="front" playing speed={1} soft={false} seated={false} loop restartKey={0} compact />
          </Suspense>
        </div>
      </section>

      <section className="grid3">
        <a className="feature" href="#/demostraciones"><h3>1 · Aprendé</h3><p>El instructor virtual demuestra el ejercicio completo, de frente y de costado, con subtítulos.</p></a>
        <a className="feature" href="#/camara"><h3>2 · Te observamos</h3><p>MediaPipe detecta tus articulaciones, calcula ángulos y reconoce solo el ejercicio elegido.</p></a>
        <a className="feature" href="#/profesor"><h3>3 · Te corregimos</h3><p>El profesor digital cuenta en voz alta, corrige la técnica y registra cada sesión.</p></a>
      </section>

      {!canTrain(health) && <HealthGate />}

      <section className="card note">
        <h3>Privacidad y seguridad</h3>
        <ul>
          <li>El video de la cámara se procesa <b>localmente</b> en tu navegador. No se envían imágenes a ningún servidor.</li>
          <li>Tus sesiones se guardan solo en este dispositivo.</li>
          <li>La app no mide calorías ni datos fisiológicos que la cámara no puede medir.</li>
          <li>Podés detener cualquier ejercicio de inmediato con el botón <b>⛔ Detener</b>.</li>
        </ul>
      </section>
    </div>
  );
}
