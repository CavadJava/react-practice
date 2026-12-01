import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, useApi } from '../api.js';
import CarImage from './CarImage.jsx';
import './valuation.css';

// "Maşınım neçəyə gedər?" — market estimate from comparable listings in our DB
// (ported from turbo.az/web Valuation, backed by GET /api/valuation).
const nf = (n) => Math.round(n).toLocaleString('az-AZ').replace(/,/g, ' ');
const azn = (n) => nf(n) + ' ₼';
const CONF = { high: ['Yüksək', 'good'], medium: ['Orta', 'fair'], low: ['Aşağı', 'bad'] };
const YEAR_NOW = new Date().getFullYear();

async function getValuation(q) {
  const res = await fetch('/api/valuation?' + q);
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.error || 'Qiymətləndirmə alınmadı');
  return d;
}

export default function Valuation() {
  const brandsQ = useApi(api.brands, []);
  const brands = (brandsQ.data || []).filter((b) => b.count > 0);
  const [sp, setSp] = useSearchParams();
  const [form, setForm] = useState(() => Object.fromEntries(['brand', 'model', 'year', 'km', 'price'].map((k) => [k, sp.get(k) || ''])));
  const spKey = sp.toString();
  useEffect(() => { setForm(Object.fromEntries(['brand', 'model', 'year', 'km', 'price'].map((k) => [k, sp.get(k) || '']))); }, [spKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const put = (k) => (e) => setForm((p) => ({ ...p, [k]: e.target.value, ...(k === 'brand' ? { model: '' } : {}) }));
  const models = brands.find((b) => b.name === form.brand)?.models || [];
  const ready = form.brand && form.model && form.year;
  const submit = (e) => {
    e.preventDefault();
    if (!ready) return;
    setSp(Object.fromEntries(Object.entries(form).filter(([, v]) => v)));
  };

  const q = sp.get('brand') && sp.get('model') && sp.get('year')
    ? new URLSearchParams(Object.fromEntries(['brand', 'model', 'year', 'km'].filter((k) => sp.get(k)).map((k) => [k, sp.get(k)]))).toString() : '';
  const res = useApi(() => (q ? getValuation(q) : Promise.resolve(null)), [q]);
  const v = res.loading ? null : res.data;
  const price = +(sp.get('price') || 0);
  const km = +(sp.get('km') || 0);
  const [band, setBand] = useState(null);
  useEffect(() => setBand(null), [q]);

  const comps = useMemo(() => (v?.comps || []).filter((c) => !band || (c.price_azn >= band.lo && c.price_azn < band.hi)), [v, band]);

  return (
    <div className="val">
      <section className="hero val-hero">
        <h1>Maşınım neçəyə gedər?</h1>
        <p>Saytdakı oxşar elanlara əsasən bazar qiymətini hesablayırıq — marka, model, il və yürüşü seçin.</p>
        <form className="val-form" onSubmit={submit}>
          <select value={form.brand} onChange={put('brand')} aria-label="Marka">
            <option value="">Marka</option>
            {brands.map((b) => <option key={b.id} value={b.name}>{b.name}</option>)}
          </select>
          <select value={form.model} onChange={put('model')} disabled={!form.brand} aria-label="Model">
            <option value="">{form.brand ? 'Model' : 'Əvvəl marka'}</option>
            {models.map((m) => <option key={m.id} value={m.name}>{m.name}</option>)}
          </select>
          <select value={form.year} onChange={put('year')} aria-label="Buraxılış ili">
            <option value="">İl</option>
            {Array.from({ length: YEAR_NOW - 1989 }, (_, i) => YEAR_NOW + 1 - i).map((y) => <option key={y}>{y}</option>)}
          </select>
          <input type="number" inputMode="numeric" placeholder="Yürüş, km" value={form.km} onChange={put('km')} aria-label="Yürüş" />
          <input type="number" inputMode="numeric" placeholder="Sizin qiymət, ₼ (istəyə bağlı)" value={form.price} onChange={put('price')} aria-label="Sizin qiymət" />
          <button className="btn btn-primary" disabled={!ready}>Qiymətləndir</button>
        </form>
      </section>

      {!q ? (
        <div className="empty">Marka, model və ili seçib <b>Qiymətləndir</b> düyməsini basın.</div>
      ) : res.loading ? (
        <div className="empty">Hesablanır…</div>
      ) : res.error ? (
        <div className="empty">{res.error.message}</div>
      ) : v.n === 0 ? (
        <div className="empty">
          {sp.get('brand')} {sp.get('model')} ({sp.get('year')} ±1) üçün hələ kifayət qədər elan yoxdur.
          <div style={{ marginTop: 10 }}><Link className="link" to={`/elanlar?brand=${encodeURIComponent(sp.get('brand'))}&model=${encodeURIComponent(sp.get('model'))}`}>Bu modelin elanlarına bax →</Link></div>
        </div>
      ) : (
        <>
          <div className="val-grid">
            <div className="val-card val-main">
              <div className="muted small">{sp.get('brand')} {sp.get('model')}, {sp.get('year')}{km ? ` · ${nf(km)} km` : ''}</div>
              <div className="val-est">{azn(v.estimate)}</div>
              <div className="val-range">Ədalətli aralıq: <b>{azn(v.low)} – {azn(v.high)}</b></div>
              <div className="val-meta">
                <span className={'val-pill ' + (CONF[v.confidence]?.[1] || '')}>Etibarlılıq: {CONF[v.confidence]?.[0] || '—'}</span>
                <span className="muted small">{v.n} elan əsasında · {v.basis === 'year' ? `yalnız ${sp.get('year')}` : `${+sp.get('year') - 1}–${+sp.get('year') + 1} illəri`}{v.outliers ? ` · ${v.outliers} kənar qiymət çıxarıldı` : ''}</span>
              </div>
              {v.per_10k_km > 0 && <div className="muted small">Hər 10 000 km yürüş qiyməti təxminən <b>{azn(v.per_10k_km)}</b> azaldır.</div>}
              {price > 0 && <Verdict price={price} v={v} />}
            </div>

            <div className="val-card">
              <div className="val-stats">
                <Stat k="Minimum" val={azn(v.min)} /><Stat k="Median" val={azn(v.median)} /><Stat k="Maksimum" val={azn(v.max)} />
              </div>
              <h4>Qiymət paylanması</h4>
              <Histogram v={v} price={price} band={band} onPick={(b) => setBand(band?.from === b.from ? null : b)} />
              {v.by_year.length > 1 && (
                <>
                  <h4>İllər üzrə median</h4>
                  <div className="val-years">
                    {v.by_year.map((y) => (
                      <div key={y.year} className={'val-year' + (String(y.year) === sp.get('year') ? ' on' : '')}>
                        <b>{y.year}</b><span>{azn(y.median)}</span><small className="muted">{y.count} elan</small>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="val-comps-head">
            <h2 className="section-title">Oxşar elanlar <span className="muted">({comps.length})</span></h2>
            {band && <button className="link" onClick={() => setBand(null)}>{azn(band.from)} – {azn(band.to)} filtrini sil ×</button>}
          </div>
          <div className="val-comps">
            {comps.slice(0, 30).map((c) => {
              const inner = (
                <>
                  <div className="val-comp-img"><CarImage src={c.image || undefined} alt={c.title} /></div>
                  <div className="val-comp-body">
                    <b>{azn(c.price_azn)}</b>
                    <span>{c.title}, {c.year}</span>
                    <small className="muted">{nf(c.km)} km · {c.city}{!c.visible && ' · bazar datası'}</small>
                  </div>
                </>
              );
              return c.visible
                ? <Link key={c.id} to={`/elan/${c.id}`} className="val-comp">{inner}</Link>
                : <div key={c.id} className="val-comp off" title="Statistikaya daxildir, amma saytda elan kimi göstərilmir">{inner}</div>;
            })}
          </div>
        </>
      )}
    </div>
  );
}

function Stat({ k, val }) {
  return <div className="val-stat"><span className="muted small">{k}</span><b>{val}</b></div>;
}

// Where the user's price sits against the market (scale: low−25% … high+25%).
function Verdict({ price, v }) {
  const d = Math.round((price / v.estimate - 1) * 100);
  const tone = price < v.low ? 'good' : price > v.high ? 'bad' : 'fair';
  const text = tone === 'good' ? `Bazardan ${Math.abs(d)}% ucuz — sərfəli qiymət`
    : tone === 'bad' ? `Bazardan ${Math.abs(d)}% baha` : 'Bazar qiymətinə uyğundur';
  const lo = v.low * 0.75, hi = v.high * 1.25;
  const pos = (x) => Math.min(100, Math.max(0, ((x - lo) / (hi - lo)) * 100));
  return (
    <div className={'val-verdict ' + tone}>
      <div className="small">Sizin qiymət: <b>{azn(price)}</b></div>
      <div className="val-verdict-text">{text}</div>
      <div className="val-bar">
        <span className="val-band" style={{ left: pos(v.low) + '%', width: pos(v.high) - pos(v.low) + '%' }} />
        <span className="val-median" style={{ left: pos(v.estimate) + '%' }} />
        <span className="val-marker" style={{ left: pos(price) + '%' }} />
      </div>
      <div className="val-scale small muted"><span>{azn(lo)}</span><span>təxmini {azn(v.estimate)}</span><span>{azn(hi)}</span></div>
    </div>
  );
}

function Histogram({ v, price, band, onPick }) {
  if (!v.histogram.length) return <div className="muted small">Paylanma üçün elan azdır.</div>;
  const max = Math.max(1, ...v.histogram.map((b) => b.count));
  return (
    <div className="val-hist">
      {v.histogram.map((b, i) => {
        const mine = price >= b.from && price < b.to;
        const est = v.estimate >= b.from && v.estimate < b.to;
        const on = band && band.from === b.from;
        return (
          <button type="button" key={b.from} className={'val-col' + (on ? ' on' : '')} disabled={!b.count}
            onClick={() => onPick({ ...b, lo: i === 0 ? 0 : b.from, hi: i === v.histogram.length - 1 ? Infinity : b.to })}
            title={`${azn(b.from)} – ${azn(b.to)}: ${b.count} elan`} aria-pressed={!!on}>
            <span className="val-n">{b.count || ''}</span>
            <i className={(mine ? 'mine ' : '') + (est ? 'est' : '')} style={{ height: `${(b.count / max) * 100}%` }} />
            <small>{nf(b.from / 1000)}k</small>
          </button>
        );
      })}
    </div>
  );
}
