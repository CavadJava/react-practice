import { Link, useLocation } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useCompare, COMPARE_MAX } from '../compare.js';
import PriceBadge from './PriceBadge.jsx';
import { bodies, fuels, gearboxes } from '../data/mock.js';
import CarImage, { thumbUrl } from './CarImage.jsx';
import { fmtPrice, fmtKm } from '../format.js';
import './compare.css';

const drives = { front: 'Ön', rear: 'Arxa', awd: 'Tam (4x4)' };
const nf = (n) => Math.round(n).toLocaleString('az-AZ').replace(/,/g, ' ');

// row: { label, fmt(l) -> string|null, num?(l) -> number|null, best?: 'min'|'max', unit?: delta suffix }
const SECTIONS = [
  ['Əsas', [
    { label: 'Qiymət', fmt: fmtPrice, num: (l) => l.price_azn, best: 'min', unit: ' ₼' },
    { label: 'Buraxılış ili', fmt: (l) => l.year, num: (l) => l.year, best: 'max', unit: ' il' },
    { label: 'Yürüş', fmt: (l) => fmtKm(l.mileage_km), num: (l) => l.mileage_km, best: 'min', unit: ' km' },
    { label: 'Şəhər', fmt: (l) => l.city },
    { label: 'Vəziyyəti', fmt: (l) => (l.is_new ? 'Yeni' : l.has_damage ? 'Vuruğu var' : 'Vuruğu yoxdur') },
  ]],
  ['Mühərrik və ötürmə', [
    { label: 'Mühərrik', fmt: (l) => (l.engine_l ? l.engine_l + ' L' : null) },
    { label: 'Güc', fmt: (l) => (l.power_hp ? l.power_hp + ' a.g.' : null), num: (l) => l.power_hp || null, best: 'max', unit: ' a.g.' },
    { label: 'Yanacaq', fmt: (l) => fuels[l.fuel] || l.fuel },
    { label: 'Sürətlər qutusu', fmt: (l) => gearboxes[l.gearbox] || l.gearbox },
    { label: 'Ötürücü', fmt: (l) => drives[l.drive] || null },
    { label: 'Batareya', fmt: (l) => (l.battery_kwh ? l.battery_kwh + ' kWh' : null) },
  ]],
  ['Kuzov', [
    { label: 'Ban növü', fmt: (l) => bodies[l.body] || l.body },
    { label: 'Rəng', key: (l) => l.color_name || l.color, fmt: (l) => (l.color_name || l.color ? <span className="cmp-color"><i style={{ background: l.color || 'transparent' }} />{l.color_name || ''}</span> : null) },
  ]],
  ['Digər', [
    { label: 'VIN', fmt: (l) => (l.vin ? 'Var' : 'Yoxdur') },
    { label: 'Kredit', fmt: (l) => (l.credit ? 'Var' : 'Yoxdur') },
    { label: 'Barter', fmt: (l) => (l.barter ? 'Var' : 'Yoxdur') },
    { label: 'Yığıldığı bazar', fmt: (l) => l.market_origin || null },
  ]],
];

const empty = (v) => v == null || v === '';

export default function Compare() {
  const cmp = useCompare();
  const [items, setItems] = useState({});
  const [diffOnly, setDiffOnly] = useState(false);
  const key = cmp.ids.join(',');
  useEffect(() => {
    let alive = true;
    cmp.ids.forEach((id) => {
      if (items[id]) return;
      api.listing(id)
        .then((l) => alive && setItems((s) => ({ ...s, [id]: l })))
        .catch((e) => alive && setItems((s) => ({ ...s, [id]: { error: e } })));
    });
    return () => { alive = false; };
  }, [key]);

  const list = cmp.ids.map((id) => ({ id, l: items[id] }));
  if (!list.length) {
    return (
      <div className="cmp-page">
        <div className="cmp-empty">
          <div className="cmp-empty-ico" aria-hidden="true">⇆</div>
          <h1>Müqayisə siyahısı boşdur</h1>
          <p className="muted">Elan kartlarında “⇆ Müqayisə et” düyməsini basaraq 3 avtomobilə qədər seçin.</p>
          <Link to="/" className="btn btn-primary">Elanlara keç</Link>
        </div>
      </div>
    );
  }
  const valid = (l) => l && !l.error;
  const ok = list.filter((x) => valid(x.l)).map((x) => x.l);
  const cols = list.length + (list.length < COMPARE_MAX ? 1 : 0);

  const sections = SECTIONS.map(([title, rows]) => [title, rows.map((r) => {
    const vals = list.map(({ l }) => (valid(l) ? r.fmt(l) : null));
    const shown = vals.filter((v, i) => valid(list[i].l));
    const allEmpty = shown.every(empty);
    // rows rendering JSX supply `key` (plain value) so equality is not '[object Object]' for everything
    const keys = list.filter(({ l }) => valid(l)).map(({ l }) => (r.key ? r.key(l) ?? '' : null));
    const differs = r.key ? new Set(keys).size > 1 : new Set(shown.map((v) => (empty(v) ? '' : String(v)))).size > 1;
    let best = null;
    if (r.num && differs && ok.length > 1) {
      const nums = ok.map(r.num).filter((v) => v != null);
      if (nums.length > 1 && new Set(nums).size > 1) best = r.best === 'min' ? Math.min(...nums) : Math.max(...nums);
    }
    return { ...r, vals, allEmpty, differs, best };
  }).filter((r) => !r.allEmpty && (!diffOnly || r.differs))]).filter(([, rows]) => rows.length);

  const cell = (r, l, v) => {
    if (!valid(l)) return <span className="muted">…</span>;
    if (empty(v)) return <span className="cmp-na">—</span>;
    if (r.best == null) return v;
    const n = r.num(l);
    if (n == null) return v;
    if (n === r.best) return <><span className="cmp-best-val">{v}</span><span className="cmp-best-tag">Ən yaxşı</span></>;
    const d = Math.abs(n - r.best);
    return <>{v}<span className="cmp-delta">{(n > r.best ? '+' : '−') + nf(d) + r.unit}</span></>;
  };

  return (
    <div className="cmp-page">
      <Link to="/" className="back">← Elanlara qayıt</Link>
      <div className="cmp-head">
        <h1>Müqayisə <span className="muted">({list.length}/{COMPARE_MAX})</span></h1>
        <div className="cmp-actions">
          <label className="cmp-switch">
            <input type="checkbox" checked={diffOnly} onChange={(e) => setDiffOnly(e.target.checked)} />
            <span>Yalnız fərqləri göstər</span>
          </label>
          <button type="button" className="btn btn-ghost cmp-clear" onClick={cmp.clear}>Siyahını təmizlə</button>
        </div>
      </div>
      <div className="cmp-scroll">
        <table className="cmp-table" style={{ '--cols': cols }}>
          <thead>
            <tr>
              <th className="cmp-label" scope="col"><span className="sr-only">Xüsusiyyət</span></th>
              {list.map(({ id, l }) => (
                <th key={id} scope="col" className="cmp-car">
                  <button type="button" className="cmp-x" aria-label="Müqayisədən çıxar" title="Çıxar" onClick={() => cmp.toggle(id)}>×</button>
                  {!l ? <div className="cmp-car-ph muted">Yüklənir…</div> : l.error ? <div className="cmp-car-ph muted">Elan #{id} tapılmadı</div> : (
                    <>
                      <Link to={`/elan/${id}`} className="cmp-photo">
                        <CarImage src={l.images?.[0] && thumbUrl(l.images[0])} alt={`${l.brand} ${l.model}`} color={l.color || undefined} body={l.body} />
                      </Link>
                      <Link to={`/elan/${id}`} className="cmp-name">{l.brand} {l.model}<span className="muted">, {l.year}</span></Link>
                      <div className="cmp-price">{fmtPrice(l)}</div>
                      <PriceBadge market={l.market} />
                      <Link to={`/elan/${id}`} className="cmp-open">Elana bax →</Link>
                    </>
                  )}
                </th>
              ))}
              {list.length < COMPARE_MAX && (
                <th scope="col" className="cmp-car cmp-add-col">
                  <Link to="/" className="cmp-add"><span aria-hidden="true">+</span>Avtomobil əlavə et</Link>
                </th>
              )}
            </tr>
          </thead>
          {sections.map(([title, rows]) => (
            <tbody key={title}>
              <tr className="cmp-sec"><th className="cmp-label" scope="rowgroup">{title}</th><td colSpan={cols} /></tr>
              {rows.map((r) => (
                <tr key={r.label}>
                  <th className="cmp-label" scope="row">{r.label}</th>
                  {list.map(({ id, l }, i) => (
                    <td key={id} className={r.best != null && valid(l) && r.num(l) === r.best ? 'best' : ''}>{cell(r, l, r.vals[i])}</td>
                  ))}
                  {list.length < COMPARE_MAX && <td className="cmp-add-col" />}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
        {!sections.length && <p className="muted cmp-nodiff">Seçilmiş avtomobillər arasında fərq yoxdur.</p>}
      </div>
      <p className="muted small cmp-legend">Yaşıl — ən yaxşı dəyər (ən aşağı qiymət, ən az yürüş, ən yeni il, ən yüksək güc); yalnız dəyərlər fərqli olduqda göstərilir.</p>
    </div>
  );
}

export function CompareBar() {
  const cmp = useCompare();
  const { pathname } = useLocation();
  if (!cmp.ids.length || pathname === '/muqayise') return null;   // the page itself already shows the list
  return (
    <div className="cmp-bar">
      <span>⇆</span>
      <Link to="/muqayise">Müqayisə ({cmp.ids.length})</Link>
      <button onClick={cmp.clear} aria-label="Müqayisə siyahısını təmizlə">✕</button>
    </div>
  );
}

export function CompareToggle({ id, className = 'cmp-btn', short = false }) {
  const cmp = useCompare();
  const on = cmp.has(id);
  return (
    <button
      type="button"
      className={className + (on ? ' active' : '')}
      disabled={!on && cmp.full}
      title={!on && cmp.full ? 'Maksimum 3 elan müqayisə etmək olar' : undefined}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); cmp.toggle(id); }}
     aria-pressed={on} aria-label={on ? 'Müqayisədən çıxar' : 'Müqayisəyə əlavə et'}
    >{on ? '✓ Müqayisədə' : short ? '⇆ Müqayisə' : '⇆ Müqayisə et'}</button>
  );
}
