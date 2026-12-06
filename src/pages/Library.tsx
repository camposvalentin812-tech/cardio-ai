import { useMemo, useState } from 'react';
import { CATEGORY_LABEL, EXERCISES } from '../data/exercises';
import { ExerciseCard } from '../components/ExerciseCard';
import type { Category } from '../types';

export default function Library() {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<Category | 'all'>(() => (new URLSearchParams(window.location.hash.split('?')[1]).get('cat') as Category) || 'all');
  const [impact, setImpact] = useState('all');
  const list = useMemo(() => EXERCISES.filter((e) =>
    (cat === 'all' || e.category === cat) && (impact === 'all' || e.impact === impact) &&
    (q === '' || `${e.name} ${e.summary} ${e.muscles.join(' ')}`.toLowerCase().includes(q.toLowerCase()))), [q, cat, impact]);
  return (
    <div className="page">
      <h1>Biblioteca de ejercicios</h1>
      <div className="filters">
        <input placeholder="Buscar por nombre o músculo…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={cat} onChange={(e) => setCat(e.target.value as Category | 'all')}>
          <option value="all">Todas las categorías</option>
          {Object.entries(CATEGORY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select value={impact} onChange={(e) => setImpact(e.target.value)}>
          <option value="all">Cualquier impacto</option>
          <option>Muy bajo</option><option>Bajo</option><option>Bajo-moderado</option>
        </select>
      </div>
      <p className="muted">{list.length} ejercicios</p>
      <div className="ex-grid">{list.map((e) => <ExerciseCard key={e.id} ex={e} />)}</div>
    </div>
  );
}
