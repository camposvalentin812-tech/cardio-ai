import { Fragment, useState } from 'react';
import { download, exportCSV, store, useStore } from '../storage/store';
import { VIEW_LABEL } from '../components/ExerciseCard';

const fmt = (iso: string) => new Date(iso).toLocaleString('es-AR', { dateStyle: 'medium', timeStyle: 'short' });
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export default function History() {
  const sessions = useStore(() => store.sessions());
  const [open, setOpen] = useState<string | null>(null);
  const [filter, setFilter] = useState('all');
  const names = [...new Set(sessions.map((s) => s.exerciseName))];
  const list = sessions.filter((s) => filter === 'all' || s.exerciseName === filter);
  return (
    <div className="page">
      <h1>Historial</h1>
      <div className="controls">
        <select value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="all">Todos los ejercicios</option>{names.map((n) => <option key={n}>{n}</option>)}
        </select>
        <button className="btn small" disabled={!sessions.length} onClick={() => download('cardio-ai-historial.csv', exportCSV(sessions), 'text/csv')}>Exportar CSV</button>
        <button className="btn small" disabled={!sessions.length} onClick={() => download('cardio-ai-historial.json', JSON.stringify(sessions, null, 2), 'application/json')}>Exportar JSON</button>
      </div>
      {list.length === 0 ? <p className="muted">Todavía no hay sesiones registradas. <a href="#/entrenar">Empezá un entrenamiento</a>.</p> : (
        <div className="table-wrap">
          <table className="history">
            <thead><tr><th>Fecha</th><th>Ejercicio</th><th>Correctas</th><th>Incorrectas</th><th>Tiempo</th><th></th></tr></thead>
            <tbody>
              {list.map((s) => (
                <Fragment key={s.id}>
                  <tr onClick={() => setOpen(open === s.id ? null : s.id)} className="clickable">
                    <td>{fmt(s.date)}</td>
                    <td>{s.exerciseName}{s.softMode ? ' (suave)' : ''}{!s.completed ? ' · detenida' : ''}{s.simulated ? ' · simulación' : ''}</td>
                    <td className="good">{s.correctReps}{s.targetReps ? `/${s.targetReps}` : ''}</td>
                    <td className="warn">{s.incorrectReps}</td>
                    <td>{mmss(s.activeSeconds)}</td>
                    <td>{open === s.id ? '▲' : '▼'}</td>
                  </tr>
                  {open === s.id && (
                    <tr className="detail"><td colSpan={6}>
                      <p>Vista: {VIEW_LABEL[s.view]} · Intentos detectados: {s.totalAttempts}</p>
                      <h4>Errores técnicos más frecuentes</h4>
                      {Object.keys(s.errors).length ? <ul>{Object.entries(s.errors).sort((a, b) => b[1] - a[1]).map(([k, n]) => <li key={k}>{k} — {n}</li>)}</ul> : <p className="muted">Sin errores registrados.</p>}
                      <h4>Observaciones del profesor digital</h4>
                      <ul>{s.observations.map((o) => <li key={o}>{o}</li>)}</ul>
                      <button className="btn small danger" onClick={() => { if (confirm('¿Eliminar esta sesión?')) store.deleteSession(s.id); }}>Eliminar</button>
                    </td></tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
