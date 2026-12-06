import { CATEGORY_DESC, CATEGORY_LABEL, EXERCISES } from '../data/exercises';
import type { Category } from '../types';

export default function Categories() {
  const cats = Object.keys(CATEGORY_LABEL) as Category[];
  return (
    <div className="page">
      <h1>Categorías</h1>
      <div className="cat-grid">
        {cats.map((c) => {
          const list = EXERCISES.filter((e) => e.category === c);
          return (
            <section key={c} className={`card cat-card cat-${c}`}>
              <h2>{CATEGORY_LABEL[c]}</h2>
              <p>{CATEGORY_DESC[c]}</p>
              <ol>{list.map((e) => <li key={e.id}><a href={`#/demo/${e.id}`}>{e.name}</a> <span className="muted">· {e.impact}</span></li>)}</ol>
              <a className="btn" href={`#/biblioteca?cat=${c}`}>Ver en la biblioteca</a>
            </section>
          );
        })}
      </div>
    </div>
  );
}
