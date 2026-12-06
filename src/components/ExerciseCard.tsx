import type { Exercise } from '../types';
import { CATEGORY_LABEL } from '../data/exercises';

export const VIEW_LABEL = { front: 'Frontal', side: 'Lateral' } as const;
export const POSTURE_LABEL = { standing: 'De pie', seated: 'Sentado', any: 'De pie o sentado' } as const;

export function ExerciseCard({ ex }: { ex: Exercise }) {
  return (
    <article className="ex-card">
      <div className="ex-num">{String(ex.number).padStart(2, '0')}</div>
      <h3>{ex.name}</h3>
      <div className="tags">
        <span className={`tag cat-${ex.category}`}>{CATEGORY_LABEL[ex.category]}</span>
        <span className="tag">Impacto: {ex.impact}</span>
        <span className="tag">{POSTURE_LABEL[ex.posture]}</span>
      </div>
      <p>{ex.summary}</p>
      <div className="ex-actions">
        <a className="btn" href={`#/demo/${ex.id}`}>▶ Ver instructor</a>
        <a className="btn primary" href={`#/entrenar/${ex.id}`}>Entrenar</a>
      </div>
    </article>
  );
}
