import { CATEGORY_LABEL, EXERCISES } from '../data/exercises';
import { canTrain, HealthGate } from '../components/Safety';
import { store, useStore } from '../storage/store';
import type { Category } from '../types';

export default function TrainSelect() {
  const health = useStore(() => store.health());
  return (
    <div className="page">
      <h1>Entrenamiento</h1>
      {!canTrain(health) ? <HealthGate /> : (
        <>
          <p className="lead">Elegí el ejercicio. Te recomendamos ver primero la demostración del instructor.</p>
          {(Object.keys(CATEGORY_LABEL) as Category[]).map((c) => (
            <section key={c}>
              <h2>{CATEGORY_LABEL[c]}</h2>
              <div className="demo-list">
                {EXERCISES.filter((e) => e.category === c).map((e) => (
                  <div key={e.id} className={`demo-item cat-${c}`}>
                    <span className="ex-num">{e.number}</span>
                    <span>{e.name}</span>
                    <a className="btn small" href={`#/demo/${e.id}`}>Ver</a>
                    <a className="btn small primary" href={`#/entrenar/${e.id}`}>Entrenar</a>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </>
      )}
    </div>
  );
}
