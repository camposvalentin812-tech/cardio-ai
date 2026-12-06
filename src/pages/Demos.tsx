import { CATEGORY_LABEL, EXERCISES } from '../data/exercises';
import type { Category } from '../types';

export default function Demos() {
  return (
    <div className="page">
      <h1>Instructor virtual</h1>
      <p className="lead">Elegí un ejercicio para ver al instructor 3D realizarlo completo: posición inicial, movimiento y posición final, desde el frente o el costado, con subtítulos y versión suave.</p>
      {(Object.keys(CATEGORY_LABEL) as Category[]).map((c) => (
        <section key={c}>
          <h2>{CATEGORY_LABEL[c]}</h2>
          <div className="demo-list">
            {EXERCISES.filter((e) => e.category === c).map((e) => (
              <a key={e.id} className={`demo-item cat-${c}`} href={`#/demo/${e.id}`}>
                <span className="ex-num">{e.number}</span>
                <span>{e.name}</span>
                <span className="play">▶</span>
              </a>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
