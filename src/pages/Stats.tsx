import { store, useStore } from '../storage/store';

export default function Stats() {
  const sessions = useStore(() => store.sessions());
  const correct = sessions.reduce((s, r) => s + r.correctReps, 0);
  const incorrect = sessions.reduce((s, r) => s + r.incorrectReps, 0);
  const secs = sessions.reduce((s, r) => s + r.activeSeconds, 0);
  const accuracy = correct + incorrect ? Math.round((correct / (correct + incorrect)) * 100) : 0;

  // últimos 14 días
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (13 - i));
    const key = d.toDateString();
    const reps = sessions.filter((s) => new Date(s.date).toDateString() === key).reduce((a, s) => a + s.correctReps, 0);
    return { label: d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' }), reps };
  });
  const maxDay = Math.max(1, ...days.map((d) => d.reps));

  const byEx = new Map<string, { c: number; i: number; n: number; t: number }>();
  for (const s of sessions) {
    const e = byEx.get(s.exerciseName) ?? { c: 0, i: 0, n: 0, t: 0 };
    e.c += s.correctReps; e.i += s.incorrectReps; e.n++; e.t += s.activeSeconds;
    byEx.set(s.exerciseName, e);
  }
  const errors = new Map<string, number>();
  for (const s of sessions) for (const [k, n] of Object.entries(s.errors)) errors.set(k, (errors.get(k) ?? 0) + n);
  const topErrors = [...errors.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  const maxEx = Math.max(1, ...[...byEx.values()].map((e) => e.c));

  return (
    <div className="page">
      <h1>Estadísticas</h1>
      <p className="muted">Solo se muestran datos medidos realmente por la cámara (repeticiones y tiempo). No se estiman calorías ni datos fisiológicos.</p>
      <div className="kpis">
        <div className="kpi"><b>{sessions.length}</b><span>sesiones</span></div>
        <div className="kpi"><b>{correct}</b><span>repeticiones correctas</span></div>
        <div className="kpi"><b>{accuracy}%</b><span>precisión técnica</span></div>
        <div className="kpi"><b>{Math.round(secs / 60)}</b><span>minutos activos</span></div>
      </div>
      <section className="card">
        <h3>Repeticiones correctas · últimos 14 días</h3>
        <div className="bars" role="img" aria-label="Repeticiones por día">
          {days.map((d) => (
            <div key={d.label} className="bar-col" title={`${d.label}: ${d.reps}`}>
              <span className="bar-val">{d.reps || ''}</span>
              <div className="bar" style={{ height: `${(d.reps / maxDay) * 100}%` }} />
              <span className="bar-lab">{d.label}</span>
            </div>
          ))}
        </div>
      </section>
      <div className="grid2">
        <section className="card">
          <h3>Por ejercicio</h3>
          {byEx.size === 0 ? <p className="muted">Sin datos todavía.</p> : [...byEx.entries()].sort((a, b) => b[1].c - a[1].c).map(([n, e]) => (
            <div key={n} className="hbar">
              <span>{n}</span>
              <div className="hbar-track"><div style={{ width: `${(e.c / maxEx) * 100}%` }} /></div>
              <span className="muted small">{e.c} ✓ · {e.i} ✗ · {e.n} ses.</span>
            </div>
          ))}
        </section>
        <section className="card">
          <h3>Errores técnicos más frecuentes</h3>
          {topErrors.length === 0 ? <p className="muted">Sin errores registrados.</p> : <ol>{topErrors.map(([k, n]) => <li key={k}>{k} <span className="muted">({n})</span></li>)}</ol>}
        </section>
      </div>
    </div>
  );
}
