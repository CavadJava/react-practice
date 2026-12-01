import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAsync, useDebounced, useRefData } from '../hooks.js';
import { Grid } from '../components/ListingCard.jsx';
import { ErrorBox } from './Home.jsx';

const FILTER_KEYS = ['q', 'category', 'city', 'condition', 'minPrice', 'maxPrice', 'sort', 'page'];
const SORTS = [
  ['newest', 'Ən yenilər'],
  ['price_asc', 'Ucuzdan bahaya'],
  ['price_desc', 'Bahadan ucuza'],
  ['popular', 'Populyar'],
];

export default function Search() {
  const [params, setParams] = useSearchParams();
  const ref = useRefData();
  const [filtersOpen, setFiltersOpen] = useState(false);

  const query = Object.fromEntries(FILTER_KEYS.filter((k) => params.get(k)).map((k) => [k, params.get(k)]));
  const key = new URLSearchParams(query).toString();
  const res = useAsync(() => api.listings({ ...query, limit: 24 }), [key]);

  const update = (patch) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) (v ? next.set(k, v) : next.delete(k));
    if (!('page' in patch)) next.delete('page');
    setParams(next);
  };

  const categories = ref.data?.categories ?? [];
  const catName = categories.find((c) => c.slug === query.category)?.name;
  const active = ['category', 'city', 'condition', 'minPrice', 'maxPrice', 'q'].filter((k) => query[k]);

  return (
    <div className="search">
      <aside className={`filters ${filtersOpen ? 'is-open' : ''}`}>
        <div className="filters__head">
          <h3>Filtrlər</h3>
          <button className="link" onClick={() => setFiltersOpen(false)} aria-label="Bağla">
            ✕
          </button>
        </div>

        <Field label="Kateqoriya">
          <select value={query.category ?? ''} onChange={(e) => update({ category: e.target.value })}>
            <option value="">Bütün kateqoriyalar</option>
            {categories.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name} ({c.count})
              </option>
            ))}
          </select>
        </Field>

        <Field label="Şəhər">
          <select value={query.city ?? ''} onChange={(e) => update({ city: e.target.value })}>
            <option value="">Bütün şəhərlər</option>
            {(ref.data?.cities ?? []).map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>

        <Field label="Qiymət, ₼">
          <PriceRange min={query.minPrice ?? ''} max={query.maxPrice ?? ''} onChange={update} />
        </Field>

        <Field label="Vəziyyəti">
          <div className="segmented">
            {[
              ['', 'Hamısı'],
              ['new', 'Yeni'],
              ['used', 'İşlənmiş'],
            ].map(([v, l]) => (
              <button
                key={v}
                className={(query.condition ?? '') === v ? 'is-active' : ''}
                onClick={() => update({ condition: v })}
              >
                {l}
              </button>
            ))}
          </div>
        </Field>

        {active.length > 0 && (
          <button className="btn btn--ghost btn--block" onClick={() => setParams({})}>
            Filtrləri sıfırla
          </button>
        )}
      </aside>

      <section className="results">
        <div className="results__bar">
          <div>
            <h1>{catName ?? (query.q ? `“${query.q}”` : 'Bütün elanlar')}</h1>
            <span className="muted">{res.data ? `${res.data.total.toLocaleString('az-AZ')} elan` : '…'}</span>
          </div>
          <div className="results__actions">
            <button className="btn btn--ghost filters-toggle" onClick={() => setFiltersOpen(true)}>
              Filtrlər {active.length > 0 && `(${active.length})`}
            </button>
            <select value={query.sort ?? 'newest'} onChange={(e) => update({ sort: e.target.value })} aria-label="Sıralama">
              {SORTS.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </div>
        </div>

        {active.length > 0 && (
          <div className="chips">
            {active.map((k) => (
              <button key={k} className="chip" onClick={() => update({ [k]: '' })}>
                {chipLabel(k, query[k], catName)} <span aria-hidden>✕</span>
              </button>
            ))}
          </div>
        )}

        {res.error && <ErrorBox error={res.error} />}
        {res.data && res.data.total === 0 ? (
          <div className="empty">
            <div className="empty__icon">🔍</div>
            <h3>Heç nə tapılmadı</h3>
            <p className="muted">Filtrləri dəyişin və ya başqa açar söz yoxlayın.</p>
          </div>
        ) : (
          <Grid items={res.data?.items ?? []} loading={res.loading} />
        )}

        {res.data && res.data.pages > 1 && (
          <Pagination page={res.data.page} pages={res.data.pages} onChange={(p) => update({ page: String(p) })} />
        )}
      </section>
    </div>
  );
}

function chipLabel(k, v, catName) {
  switch (k) {
    case 'category': return catName ?? v;
    case 'condition': return v === 'new' ? 'Yeni' : 'İşlənmiş';
    case 'minPrice': return `${v} ₼-dan`;
    case 'maxPrice': return `${v} ₼-dək`;
    case 'q': return `“${v}”`;
    default: return v;
  }
}

function Field({ label, children }) {
  return (
    <div className="field">
      <label>{label}</label>
      {children}
    </div>
  );
}

function PriceRange({ min, max, onChange }) {
  const [lo, setLo] = useState(min);
  const [hi, setHi] = useState(max);
  useEffect(() => { setLo(min); setHi(max); }, [min, max]);
  const dLo = useDebounced(lo);
  const dHi = useDebounced(hi);
  useEffect(() => {
    if (dLo !== min || dHi !== max) onChange({ minPrice: dLo, maxPrice: dHi });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dLo, dHi]);
  const clean = (v) => v.replace(/\D/g, '');
  return (
    <div className="range">
      <input inputMode="numeric" placeholder="min" value={lo} onChange={(e) => setLo(clean(e.target.value))} />
      <span>—</span>
      <input inputMode="numeric" placeholder="max" value={hi} onChange={(e) => setHi(clean(e.target.value))} />
    </div>
  );
}

function Pagination({ page, pages, onChange }) {
  const nums = [];
  for (let i = Math.max(1, page - 2); i <= Math.min(pages, page + 2); i++) nums.push(i);
  const go = (p) => { onChange(p); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  return (
    <nav className="pagination" aria-label="Səhifələr">
      <button disabled={page <= 1} onClick={() => go(page - 1)}>‹</button>
      {nums[0] > 1 && <><button onClick={() => go(1)}>1</button>{nums[0] > 2 && <span>…</span>}</>}
      {nums.map((n) => (
        <button key={n} className={n === page ? 'is-active' : ''} onClick={() => go(n)} aria-current={n === page ? 'page' : undefined}>
          {n}
        </button>
      ))}
      {nums.at(-1) < pages && <>{nums.at(-1) < pages - 1 && <span>…</span>}<button onClick={() => go(pages)}>{pages}</button></>}
      <button disabled={page >= pages} onClick={() => go(page + 1)}>›</button>
    </nav>
  );
}
