import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import CarCard from './CarCard.jsx';
import './favorites.css';

const SORTS = [
  ['recent', 'Son əlavə olunan'],
  ['price_asc', 'Qiymət: ucuzdan bahaya'],
  ['price_desc', 'Qiymət: bahadan ucuza'],
  ['year_desc', 'Buraxılış ili: yenidən köhnəyə'],
  ['km_asc', 'Yürüş: azdan çoxa'],
];
import { fmtNum as nf } from '../format.js';

export default function Favorites({ fav }) {
  // id → listing (null = no longer available). Only ids we have not seen yet are fetched, so removing a
  // favourite is instant instead of reloading the whole list.
  const cache = useRef(new Map());
  const [, bump] = useState(0);
  const [loading, setLoading] = useState(true);
  const [sort, setSort] = useState(() => { try { return localStorage.getItem('fav_sort') || 'recent'; } catch { return 'recent'; } });

  useEffect(() => {
    const missing = fav.favs.filter((id) => !cache.current.has(id));
    if (!missing.length) { setLoading(false); return undefined; }
    let alive = true;
    setLoading(true);
    Promise.all(missing.map((id) => api.listing(id).then((l) => [id, l]).catch(() => [id, null]))).then((rows) => {
      if (!alive) return;
      rows.forEach(([id, l]) => cache.current.set(id, l));
      setLoading(false);
      bump((n) => n + 1);
    });
    return () => { alive = false; };
  }, [fav.favs.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  const chooseSort = (v) => { setSort(v); try { localStorage.setItem('fav_sort', v); } catch { /* ignore */ } };

  const { items, gone } = useMemo(() => {
    const ok = [];
    const missing = [];
    // newest favourite first
    [...fav.favs].reverse().forEach((id) => {
      const l = cache.current.get(id);
      if (l) ok.push(l); else if (cache.current.has(id)) missing.push(id);
    });
    const by = {
      price_asc: (a, b) => a.price_azn - b.price_azn,
      price_desc: (a, b) => b.price_azn - a.price_azn,
      year_desc: (a, b) => b.year - a.year,
      km_asc: (a, b) => (a.mileage_km ?? 1e9) - (b.mileage_km ?? 1e9),
    }[sort];
    return { items: by ? [...ok].sort(by) : ok, gone: missing };
  }, [fav.favs, sort, loading]); // eslint-disable-line react-hooks/exhaustive-deps

  const prices = items.map((l) => l.price_azn).filter((p) => p > 0);
  const clearAll = () => {
    if (!window.confirm(`${fav.favs.length} elan seçilmişlərdən silinsin?`)) return;
    [...fav.favs].forEach((id) => fav.toggle(id));
  };
  const clearGone = () => gone.forEach((id) => fav.toggle(id));

  if (!fav.favs.length) {
    return (
      <div className="fv-empty">
        <div className="fv-empty-ic" aria-hidden="true">♡</div>
        <h1>Seçilmişləriniz boşdur</h1>
        <p>Bəyəndiyiniz elanlarda ♡ düyməsini basın — burada toplanacaq və qiymət dəyişəndə rahat müqayisə edə biləcəksiniz.</p>
        <Link to="/elanlar" className="btn btn-primary">Elanlara bax</Link>
      </div>
    );
  }

  return (
    <div className="fv">
      <header className="fv-head">
        <div>
          <h1>Seçilmişlər <span className="fv-count">{fav.favs.length}</span></h1>
          <p className="muted">
            {prices.length > 1 ? <>Qiymət aralığı: <b>{nf(Math.min(...prices))} – {nf(Math.max(...prices))} ₼</b> · </> : null}
            Bu cihazda saxlanılır
          </p>
        </div>
        <div className="fv-tools">
          <label className="fv-sort">
            <span className="muted small">Sırala</span>
            <select value={sort} onChange={(e) => chooseSort(e.target.value)}>
              {SORTS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
            </select>
          </label>
          <Link to="/muqayise" className="btn btn-ghost">⇆ Müqayisə</Link>
          <button type="button" className="btn btn-ghost fv-clear" onClick={clearAll}>Hamısını sil</button>
        </div>
      </header>

      {gone.length > 0 && (
        <div className="fv-gone" role="status">
          <span>⚠️ {gone.length} elan artıq mövcud deyil (satılıb və ya silinib).</span>
          <button type="button" className="linkbtn" onClick={clearGone}>Siyahıdan çıxar</button>
        </div>
      )}

      {loading && !items.length ? (
        <div className="grid">{fav.favs.slice(0, 8).map((id) => <div key={id} className="skeleton fv-skel" />)}</div>
      ) : (
        <div className="grid">{items.map((l) => <CarCard key={l.id} l={l} fav={fav} />)}</div>
      )}
    </div>
  );
}
