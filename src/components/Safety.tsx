import { useState } from 'react';
import { store, useStore } from '../storage/store';

export const WARNING_SIGNS = [
  'Dolor, presión u opresión en el pecho',
  'Mareos, sensación de desmayo o visión borrosa',
  'Falta de aire inusual o que no mejora al descansar',
  'Latidos muy irregulares, muy rápidos o palpitaciones fuertes',
  'Dolor en brazo, mandíbula, cuello o espalda',
  'Sudor frío, náuseas o malestar general repentino',
];

export function WarningSigns({ compact }: { compact?: boolean }) {
  return (
    <div className={`warning-box ${compact ? 'compact' : ''}`} role="alert">
      <strong>Detené el ejercicio de inmediato</strong> si sentís:
      <ul>{WARNING_SIGNS.map((w) => <li key={w}>{w}</li>)}</ul>
      <p>Sentate o recostate y <strong>buscá atención médica</strong>. Ante dolor de pecho intenso o persistente, llamá a emergencias (107 / 911 en Argentina, o el número local).</p>
    </div>
  );
}

export function StopModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Actividad detenida</h2>
        <p>Respirá con calma. Si te sentís bien, podés continuar más tarde.</p>
        <WarningSigns />
        <button className="btn primary" onClick={onClose}>Entendido</button>
      </div>
    </div>
  );
}

/** Declaración de salud obligatoria antes de entrenar. No diagnostica: solo solicita información y autorización. */
export function HealthGate({ onDone }: { onDone?: () => void }) {
  const h = useStore(() => store.health());
  const [heart, setHeart] = useState(h.heartCondition);
  const [auth, setAuth] = useState(h.professionalAuthorization);
  const [other, setOther] = useState(h.otherConditions);
  const [read, setRead] = useState(false);
  const blocked = heart && !auth;
  const save = () => {
    store.setHealth({ accepted: true, acceptedAt: new Date().toISOString(), heartCondition: heart, professionalAuthorization: auth, otherConditions: other });
    onDone?.();
  };
  return (
    <div className="card health">
      <h2>Antes de comenzar</h2>
      <p>Cardio AI es un <strong>acompañamiento de actividad física</strong>. No reemplaza a un médico, cardiólogo ni fisioterapeuta, no diagnostica enfermedades y no usa la cámara para evaluar tu salud.</p>
      <p>Que un ejercicio sea de bajo impacto <strong>no garantiza</strong> que sea seguro para vos. La app no recomienda intensidades ni rutinas terapéuticas: elegí siempre un ritmo cómodo.</p>
      <label className="check"><input type="checkbox" checked={heart} onChange={(e) => setHeart(e.target.checked)} /> Tengo una enfermedad cardíaca, hipertensión, o tuve un evento cardiovascular.</label>
      {heart && (
        <label className="check strong"><input type="checkbox" checked={auth} onChange={(e) => setAuth(e.target.checked)} /> Cuento con la <strong>autorización de mi profesional de salud</strong> para realizar este tipo de actividad física.</label>
      )}
      {blocked && <p className="alert">Para tu seguridad, necesitás la autorización de tu profesional de salud antes de usar el entrenamiento. Podés ver las demostraciones del instructor igualmente.</p>}
      <label className="check"><input type="checkbox" checked={other} onChange={(e) => setOther(e.target.checked)} /> Tengo otra condición (dolor articular, embarazo, cirugía reciente, mareos frecuentes…). Consultaré a un profesional si tengo dudas.</label>
      <WarningSigns compact />
      <label className="check"><input type="checkbox" checked={read} onChange={(e) => setRead(e.target.checked)} /> Leí esta información y entiendo que puedo detener la actividad en cualquier momento.</label>
      <button className="btn primary" disabled={!read || blocked} onClick={save}>Aceptar y continuar</button>
    </div>
  );
}

export const canTrain = (h = store.health()) => h.accepted && (!h.heartCondition || h.professionalAuthorization);
