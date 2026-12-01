import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { useCompare, COMPARE_MAX } from '../compare.js';
import { useListings } from '../listing.js';
import { formatPrice, listingHref } from '../api.js';
import '../components/compare.css';

const nf = (n) => Math.round(n).toLocaleString('az-AZ').replace(/,/g, ' ');
const km = (n) => (n == null ? null : nf(n) + ' km');

// row: { label, fmt(l), num?(l), best?: 'min'|'max', unit? }
const SECTIONS = [
  ['Əsas', [
    { label: 'Qiymət', fmt: (l) => formatPrice(l.price, l.currency), num: (l) => l.priceAZN, best: 'min', unit: ' ₼' },
    { label: 'Buraxılış ili', fmt: (l) => l.year, num: (l) => l.year, best: 'max', unit: ' il' },
    { label: 'Yürüş', fmt: (l) => km(l.km), num: (l) => l.km, best: 'min', unit: ' km' },
    { label: 'Şəhər', fmt: (l) => l.city },
    { label: 'Vəziyyəti', fmt: (l) => l.condition },
    { label: 'Yeni', fmt: (l) => l.isNew },
  ]],
  ['Mühərrik və ötürmə', [
    { label: 'Mühərrik', fmt: (l) => (l.engineL ? l.engineL + ' L' : null) },
    { label: 'Güc', fmt: (l) => (l.hp ? l.hp + ' a.g.' : null), num: (l) => l.hp, best: 'max', unit: ' a.g.' },
    { label: 'Yanacaq', fmt: (l) => l.fuel },
    { label: 'Sürətlər qutusu', fmt: (l) => l.gearbox },
    { label: 'Ötürücü', fmt: (l) => l.drive },
  ]],
  ['Kuzov', [
    { label: 'Ban növü', fmt: (l) => l.body },
    { label: 'Rəng', fmt: (l) => l.color },
    { label: 'Yerlərin sayı', fmt: (l) => l.seats },
  ]],
  ['Digər', [
    { label: 'Yığıldığı bazar', fmt: (l) => l.market },
    { label: 'Avadanlıq', fmt: (l) => (l.extras?.length ? `${l.extras.length} əlavə` : null), num: (l) => l.extras?.length ?? 0, best: 'max', unit: '' },
    { label: 'Satıcı', fmt: (l) => l.seller },
    { label: 'Baxış', fmt: (l) => (l.views ? nf(l.views) : null) },
  ]],
];

const empty = (v) => v == null || v === '';

export default function Compare() {
  const cmp = useCompare();
  const [sp, setSp] = useSearchParams();
  // shared link: /muqayise?ids=1,2,3 replaces the saved list
  useEffect(() => {
    const ids = (sp.get('ids') || '').split(',').filter((x) => /^\d+$/.test(x)).slice(0, COMPARE_MAX);
    if (ids.length) { cmp.clear(); ids.forEach(cmp.toggle); setSp({}, { replace: true }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const items = useListings(cmp.ids);
  const [diffOnly, setDiffOnly] = useState(false);
  const [copied, setCopied] = useState(false);
  const share = () => {
    const u = `${location.origin}/muqayise?ids=${cmp.ids.join(',')}`;
    navigator.clipboard?.writeText(u).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); });
  };

  const list = cmp.ids.map((id) => ({ id, l: items[id] }));
  if (!list.length) {
    return (
      <div className="cmp-page">
        <div className="cmp-empty">
          <div className="cmp-empty-ico" aria-hidden="true">⇆</div>
          <h1>Müqayisə siyahısı boşdur</h1>
          <p className="muted">Elan kartlarında “⇆ Müqayisə et” düyməsini basaraq 3 avtomobilə qədər seçin.</p>
          <Link to="/autos" className="btn btn-primary">Elanlara keç</Link>
        </div>
      </div>
    );
  }
  const valid = (l) => l && !l.error;
  const ok = list.filter((x) => valid(x.l)).map((x) => x.l);
  const cols = list.length + (list.length < COMPARE_MAX ? 1 : 0);

  const sections = SECTIONS.map(([title, rows]) => [title, rows.map((r) => {
    const vals = list.map(({ l }) => (valid(l) ? r.fmt(l) : null));
    const shown = vals.filter((_, i) => valid(list[i].l));
    const allEmpty = shown.every(empty);
    const differs = new Set(shown.map((v) => (empty(v) ? '' : String(v)))).size > 1;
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
    return <>{v}<span className="cmp-delta">{(n > r.best ? '+' : '−') + nf(Math.abs(n - r.best)) + r.unit}</span></>;
  };

  // extras present on at least one car, with a ✓/— per car
  const allExtras = [...new Set(ok.flatMap((l) => l.extras ?? []))].sort();
  const extrasRows = allExtras.filter((e) => !diffOnly || new Set(ok.map((l) => l.extras.includes(e))).size > 1);

  return (
    <div className="cmp-page">
      <Link to="/autos" className="back">← Elanlara qayıt</Link>
      <div className="cmp-head">
        <h1>Müqayisə <span className="muted">({list.length}/{COMPARE_MAX})</span></h1>
        <div className="cmp-actions">
          <label className="cmp-switch">
            <input type="checkbox" checked={diffOnly} onChange={(e) => setDiffOnly(e.target.checked)} />
            <span>Yalnız fərqləri göstər</span>
          </label>
          <button type="button" className="btn btn-ghost cmp-clear" onClick={share}>{copied ? 'Link kopyalandı ✓' : '🔗 Paylaş'}</button>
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
                      <a href={listingHref(l)} target="_blank" rel="noopener noreferrer" className="cmp-photo">
                        {l.photos?.[0] && <img src={l.photos[0]} alt={l.title} referrerPolicy="no-referrer" />}
                      </a>
                      <a href={listingHref(l)} target="_blank" rel="noopener noreferrer" className="cmp-name">{l.make} {l.model}<span className="muted">, {l.year}</span></a>
                      <div className="cmp-price">{formatPrice(l.price, l.currency)}</div>
                      <a href={listingHref(l)} target="_blank" rel="noopener noreferrer" className="cmp-open">turbo.az-da bax ↗</a>
                    </>
                  )}
                </th>
              ))}
              {list.length < COMPARE_MAX && (
                <th scope="col" className="cmp-car cmp-add-col">
                  <Link to="/autos" className="cmp-add"><span aria-hidden="true">+</span>Avtomobil əlavə et</Link>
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
          {extrasRows.length > 0 && (
            <tbody>
              <tr className="cmp-sec"><th className="cmp-label" scope="rowgroup">Avadanlıq</th><td colSpan={cols} /></tr>
              {extrasRows.map((e) => (
                <tr key={e}>
                  <th className="cmp-label" scope="row">{e}</th>
                  {list.map(({ id, l }) => (
                    <td key={id}>{!valid(l) ? '…' : l.extras.includes(e) ? <span className="cmp-best-val">✓</span> : <span className="cmp-na">—</span>}</td>
                  ))}
                  {list.length < COMPARE_MAX && <td className="cmp-add-col" />}
                </tr>
              ))}
            </tbody>
          )}
        </table>
        {!sections.length && !extrasRows.length && <p className="muted cmp-nodiff">Seçilmiş avtomobillər arasında fərq yoxdur.</p>}
      </div>
      <p className="muted small cmp-legend">Yaşıl — ən yaxşı dəyər (ən aşağı qiymət, ən az yürüş, ən yeni il, ən yüksək güc, ən çox avadanlıq). Qiymətlər müqayisə üçün AZN-ə çevrilir.</p>
    </div>
  );
}

export function CompareBar() {
  const cmp = useCompare();
  const { pathname } = useLocation();
  if (!cmp.ids.length || pathname === '/muqayise') return null;
  return (
    <div className="cmp-bar">
      <span>⇆ {cmp.ids.length} elan seçilib</span>
      <Link to="/muqayise">Müqayisə et →</Link>
      <button onClick={cmp.clear} aria-label="Müqayisə siyahısını təmizlə">✕</button>
    </div>
  );
}

export function CompareToggle({ id, className = 'cmp-btn' }) {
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
    >{on ? '✓ Müqayisədə' : '⇆ Müqayisə et'}</button>
  );
}
