import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import '../../../script/kub-search.js';

const EXAMPLES = [
  'Yasamalda 3 otaqlı mənzil',
  '28 mayda 2 otaq kirayə 1000 manata qədər',
  'Nəsimidə kupçalı təmirli 2 otaq',
  'Mərdəkanda həyət evi',
  'Kirayə ofis Səbaildə',
];

const QUICK = [
  ['Satılıq mənzil', 'mənzil satılır'],
  ['Kirayə mənzil', 'mənzil kirayə'],
  ['Yeni tikili', 'yeni tikili mənzil'],
  ['Həyət evi', 'həyət evi'],
  ['Ofis', 'ofis'],
  ['Torpaq', 'torpaq'],
];

export default function KubHome() {
  const input = useRef(null);
  const results = useRef(null);
  const [params, setParams] = useSearchParams();
  const [searched, setSearched] = useState(false);
  const K = () => window.KubSearch;

  const run = (q, { push = true } = {}) => {
    q = (q || '').trim();
    if (!q) return;
    input.current.value = q;
    setSearched(true);
    K().showResults(results.current, q, { api: '' });
    if (push) setParams({ q });
  };

  useEffect(() => {
    if (!input.current.dataset.attached) {
      K().attach(input.current, { results: results.current, api: '' });
      input.current.dataset.attached = '1';
    }
    const q = params.get('q');
    if (q) run(q, { push: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="eh">
      <section className={`eh-hero ${searched ? 'is-compact' : ''}`}>
        <div className="eh-hero__inner">
          {!searched && (
            <>
              <span className="eh-eyebrow">Bakı və bütün Azərbaycan üzrə</span>
              <h1>Arzuladığınız evi bir cümlə ilə tapın</h1>
              <p>Rayonu, otaq sayını, büdcəni sərbəst yazın — filtrləri biz qururuq.</p>
            </>
          )}
          <form
            className="eh-search"
            onSubmit={(e) => {
              e.preventDefault();
              run(input.current.value);
            }}
          >
            <svg className="eh-search__ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              ref={input}
              defaultValue={params.get('q') ?? ''}
              placeholder="Məs: Yasamalda 3 otaqlı mənzil, 200 minə qədər"
              aria-label="Axtarış"
              autoFocus
            />
            <button type="submit">Axtar</button>
          </form>
          {!searched && (
            <>
              <div className="eh-quick">
                {QUICK.map(([label, q]) => (
                  <button key={label} type="button" onClick={() => run(q)}>{label}</button>
                ))}
              </div>
              <div className="eh-examples">
                <span>Nümunələr:</span>
                {EXAMPLES.map((q) => (
                  <button key={q} type="button" onClick={() => run(q)}>{q}</button>
                ))}
              </div>
            </>
          )}
        </div>
      </section>

      {!searched && (
        <section className="eh-features">
          {[
            ['💬', 'Sərbəst yazın', 'Formlarla vaxt itirməyin — “Nəsimidə 2 otaq, kupçalı” yazmaq kifayətdir.'],
            ['🎯', 'Dəqiq filtrlər', '125 qəsəbə, 25 metro, 160 nişangah, qiymət, sahə, mərtəbə, sənəd.'],
            ['⚡', 'Ani nəticə', 'Minlərlə aktual elan arasından uyğun olanlar saniyələr içində.'],
          ].map(([ic, t, d]) => (
            <div key={t} className="eh-feature">
              <div className="eh-feature__ic">{ic}</div>
              <h3>{t}</h3>
              <p>{d}</p>
            </div>
          ))}
        </section>
      )}

      <div ref={results} className="eh-results" />
    </div>
  );
}
