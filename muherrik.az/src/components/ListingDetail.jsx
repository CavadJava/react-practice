import { Link, useParams } from 'react-router-dom';
import { useEffect, useRef, useState } from 'react';

const ZMIN = 1, ZMAX = 5;
const THUMBS = 8;   // thumbnails in the strip; the last one becomes "+N" and opens the viewer
const clampZ = (v) => Math.min(ZMAX, Math.max(ZMIN, v));

function Lightbox({ imgs, idx, setIdx, onClose, alt }) {
  const n = imgs.length;
  const [z, setZ] = useState({ s: 1, x: 0, y: 0 });       // zoom scale + pan offset (px)
  const zr = useRef(z); zr.current = z;
  const imgRef = useRef(null);
  const ptrs = useRef(new Map());                          // active pointers (pinch / drag)
  const gesture = useRef(null);
  const lastTap = useRef(0);
  const reset = () => setZ({ s: 1, x: 0, y: 0 });
  useEffect(reset, [idx]);

  // keep the zoomed photo from being dragged completely out of view
  const bound = (st) => {
    const el = imgRef.current; if (!el || st.s <= 1) return { s: Math.max(1, st.s), x: 0, y: 0 };
    const mx = (el.offsetWidth * (st.s - 1)) / 2, my = (el.offsetHeight * (st.s - 1)) / 2;
    return { s: st.s, x: Math.max(-mx, Math.min(mx, st.x)), y: Math.max(-my, Math.min(my, st.y)) };
  };
  // zoom to scale s2 keeping the point (cx, cy) (client coords) under the finger / cursor
  const zoomAt = (s2, cx, cy) => {
    const el = imgRef.current, cur = zr.current; s2 = clampZ(s2);
    if (!el) return;
    const r = el.getBoundingClientRect();
    const ox = cx - (r.left + r.width / 2), oy = cy - (r.top + r.height / 2);  // offset from current centre
    const k = s2 / cur.s;
    setZ(bound({ s: s2, x: cur.x - ox * (k - 1), y: cur.y - oy * (k - 1) }));
  };
  const zoomBy = (f) => { const r = imgRef.current?.getBoundingClientRect(); if (r) zoomAt(zr.current.s * f, r.left + r.width / 2, r.top + r.height / 2); };

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') setIdx((i) => (i - 1 + n) % n);
      if (e.key === 'ArrowRight') setIdx((i) => (i + 1) % n);
      if (e.key === '+' || e.key === '=') zoomBy(1.5);
      if (e.key === '-') zoomBy(1 / 1.5);
      if (e.key === '0') reset();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [n]);

  // mouse wheel / trackpad pinch (non-passive so the page doesn't scroll)
  useEffect(() => {
    const el = imgRef.current; if (!el) return;
    const onWheel = (e) => { e.preventDefault(); zoomAt(zr.current.s * Math.exp(-e.deltaY * 0.0025), e.clientX, e.clientY); };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [idx]);

  const onPointerDown = (e) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const p = [...ptrs.current.values()];
    if (p.length === 2) {
      gesture.current = { type: 'pinch', d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), s: zr.current.s };
    } else if (p.length === 1) {
      gesture.current = { type: 'pan', x: e.clientX, y: e.clientY, ox: zr.current.x, oy: zr.current.y, sx: e.clientX, sy: e.clientY, t: Date.now() };
    }
  };
  const onPointerMove = (e) => {
    if (!ptrs.current.has(e.pointerId)) return;
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current; if (!g) return;
    const p = [...ptrs.current.values()];
    if (g.type === 'pinch' && p.length === 2) {
      const d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
      zoomAt(g.s * (d / g.d), (p[0].x + p[1].x) / 2, (p[0].y + p[1].y) / 2);
    } else if (g.type === 'pan' && zr.current.s > 1) {
      setZ(bound({ s: zr.current.s, x: g.ox + e.clientX - g.x, y: g.oy + e.clientY - g.y }));
    }
  };
  const onPointerUp = (e) => {
    ptrs.current.delete(e.pointerId);
    const g = gesture.current;
    if (ptrs.current.size === 0) {
      gesture.current = null;
      if (g?.type === 'pan') {
        const dx = e.clientX - g.sx, dy = e.clientY - g.sy, moved = Math.hypot(dx, dy) > 10;
        if (!moved) {                                       // tap: double tap toggles zoom
          const now = Date.now();
          if (now - lastTap.current < 300) { zr.current.s > 1 ? reset() : zoomAt(2.5, e.clientX, e.clientY); lastTap.current = 0; }
          else lastTap.current = now;
        } else if (zr.current.s === 1) {                    // not zoomed: swipe = navigate / close
          if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) setIdx((i) => (i + (dx < 0 ? 1 : -1) + n) % n);
          else if (dy > 90 && Math.abs(dy) > Math.abs(dx)) onClose();
        }
      }
    } else if (ptrs.current.size === 1) {                   // pinch -> one finger left: continue as pan
      const [q] = ptrs.current.values();
      gesture.current = { type: 'pan', x: q.x, y: q.y, ox: zr.current.x, oy: zr.current.y, sx: q.x, sy: q.y, t: Date.now() };
    }
  };

  const stop = (fn) => (e) => { e.stopPropagation(); fn(); };
  const zoomed = z.s > 1.01;
  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label={alt} onClick={onClose}>
      <div className="lb-frame" onClick={(e) => e.stopPropagation()}>
        <div className="lb-bar">
          <span className="lb-count">{n > 1 ? `${idx + 1} / ${n}` : ''}</span>
          <div className="lb-zoom" role="group" aria-label="Böyütmə">
            <button onClick={() => zoomBy(1 / 1.5)} disabled={!zoomed} aria-label="Kiçilt">−</button>
            <button className="lb-zoom-val" onClick={reset} disabled={!zoomed} title="Əvvəlki ölçü (0)">{Math.round(z.s * 100)}%</button>
            <button onClick={() => zoomBy(1.5)} disabled={z.s >= ZMAX} aria-label="Böyüt">+</button>
          </div>
          <button className="lb-close" onClick={onClose} aria-label="Bağla" autoFocus>✕</button>
        </div>
        <div className="lb-stage">
          <img ref={imgRef} src={imgs[idx]} alt={alt} referrerPolicy="no-referrer" draggable="false"
            className={zoomed ? 'is-zoomed' : ''}
            style={{ transform: `translate(${z.x}px, ${z.y}px) scale(${z.s})`, transition: gesture.current ? 'none' : 'transform .18s ease' }}
            onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
            onDoubleClick={(e) => (zoomed ? reset() : zoomAt(2.5, e.clientX, e.clientY))} />
        </div>
        <div className="lb-hint">{zoomed ? 'Sürüşdürərək bax · iki dəfə toxun — geri' : 'İki barmaqla və ya iki dəfə toxunaraq böyüt'}</div>
      </div>
      {n > 1 && !zoomed && (
        <>
          <button className="gal-nav prev" onClick={stop(() => setIdx((idx - 1 + n) % n))} aria-label="Əvvəlki şəkil">‹</button>
          <button className="gal-nav next" onClick={stop(() => setIdx((idx + 1) % n))} aria-label="Növbəti şəkil">›</button>
        </>
      )}
    </div>
  );
}
import { bodies, fuels, gearboxes } from '../data/mock.js';
import { api, useApi } from '../api.js';
import { ContactSeller } from './Messages.jsx';
import CreditCalculator from './CreditCalculator.jsx';
import { estimate, nf as creditNf, useCreditConfig } from '../credit.js';
import CarImage, { thumbUrl } from './CarImage.jsx';
import CarCard from './CarCard.jsx';
import { fmtPrice, fmtKm } from '../format.js';
import PriceBadge from './PriceBadge.jsx';
import PriceHistory from './PriceHistory.jsx';
import { fmtDateAz } from '../format.js';
import TelegramButton from './TelegramButton.jsx';
import { estimateRange, ORIGIN_TIP } from '../data/ev.js';
import './ev.css';
import { CompareToggle } from './Compare.jsx';
import './compare.css';
import './detail.css';

// VIN: son 6 simvoldan başqa hamısı gizlədilir
const maskVin = (v) => (v.length > 6 ? '•'.repeat(v.length - 6) + v.slice(-6) : v);

// Listings imported from turbo.az have a placeholder owner (+994000000000) — never show that as a real contact
const IMPORT_PHONE = '+994000000000';
const isImported = (l) => l.seller?.phone === IMPORT_PHONE;

// "💳 Kreditlə al — ~850 ₼/ay": collapsed headline in the sidebar, the full calculator opens below it
function CreditBox({ l, imported }) {
  const cfg = useCreditConfig();
  if (!(l.price_azn > 0)) return null;
  const pct = Math.max(cfg?.min_down_pct ?? 20, 30);
  const m = estimate({ price: l.price_azn, down: (l.price_azn * pct) / 100, term: 48, rate: cfg?.rate ?? 16 }).monthly;
  return (
    <details className="dp-credit">
      <summary><span>💳 Kreditlə al</span><b>~{creditNf(m)} ₼/ay</b></summary>
      <CreditCalculator compact price={l.price_azn} listingId={imported ? undefined : l.id} creditOffered={imported ? undefined : !!l.credit} />
    </details>
  );
}
const sellerName = (l) => (isImported(l) ? 'turbo.az elanı' : l.seller?.name || 'Satıcı');
const fmtPhone = (p) => p.replace(/^\+994(\d{2})(\d{3})(\d{2})(\d{2})$/, '+994 $1 $2 $3 $4');
const drives = { front: 'Ön', rear: 'Arxa', awd: 'Tam (4x4)' };
const nf = (n) => Math.round(n).toLocaleString('az-AZ').replace(/,/g, ' ');
const fmtDate = (d) => fmtDateAz(d); // "29 noyabr 2026" — browser-independent month names

function relTime(d) {
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (!isFinite(s)) return '';
  if (s < 60) return 'indicə';
  const units = [[60, 'dəqiqə'], [24, 'saat'], [30, 'gün'], [12, 'ay']];
  let v = s / 60, name = 'dəqiqə';
  for (let i = 1; i <= units.length; i++) {
    name = units[i - 1][1];
    if (i === units.length || v < units[i][0]) break;
    v /= units[i][0];
  }
  if (name === 'ay' && v >= 12) return `${Math.floor(v / 12)} il əvvəl`;
  return `${Math.floor(v)} ${name} əvvəl`;
}

// Small inline stroke icons (decorative)
const P = {
  year: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  km: <><path d="M4 18a8 8 0 1 1 16 0" /><path d="M12 18l4-6" /></>,
  engine: <><path d="M4 10h3l2-3h6v3h3v7h-3v2H9l-2-3H4z" /></>,
  fuel: <><path d="M5 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h14M15 9h2a2 2 0 0 1 2 2v6a1.5 1.5 0 0 0 3 0V8l-3-3" /></>,
  battery: <><rect x="2" y="7" width="18" height="10" rx="2" /><path d="M22 11v2M11 9l-2 3h4l-2 3" /></>,
  gear: <><circle cx="6" cy="6" r="2" /><circle cx="12" cy="6" r="2" /><circle cx="18" cy="6" r="2" /><circle cx="6" cy="18" r="2" /><circle cx="12" cy="18" r="2" /><path d="M6 8v10M12 8v10M18 8v4H6" /></>,
  drive: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="2" /><path d="M12 3v7M5 16l5-3M19 16l-5-3" /></>,
  body: <><path d="M3 16v-3l2-5h14l2 5v3z" /><circle cx="7" cy="16" r="2" /><circle cx="17" cy="16" r="2" /></>,
  city: <><path d="M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12z" /><circle cx="12" cy="9" r="2.5" /></>,
  range: <><path d="M4 19h16M6 15l4-8 4 5 4-7" /></>,
  heart: <path d="M12 20s-7-4.5-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.5-9 9-9 9z" />,
  share: <><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></>,
  phone: <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" />,
  check: <path d="M5 12l5 5 9-10" />,
};
const Ico = ({ n, className = 'dt-ico' }) => <svg className={className} viewBox="0 0 24 24" aria-hidden="true" focusable="false">{P[n]}</svg>;

// Where this price sits in the comparable market (scale = median ×0.8 … ×1.2)
function MarketVerdict({ l }) {
  const m = l.market;
  if (!m) {
    return (
      <div className="mv mv-none">
        <div className="mv-title">Bazar qiymətləndirməsi</div>
        <p className="muted small">Bu model və il üçün kifayət qədər oxşar elan yoxdur (ən azı 3 lazımdır) — qiyməti oxşar elanlarla özünüz müqayisə edin.</p>
      </div>
    );
  }
  const lo = m.median_azn * 0.8, hi = m.median_azn * 1.2;
  const pos = Math.min(100, Math.max(0, ((l.price_azn - lo) / (hi - lo)) * 100));
  const d = Math.round(m.diff_pct);
  const tone = d <= -5 ? 'good' : d >= 5 ? 'bad' : 'fair';
  const text = Math.abs(d) < 1 ? 'Bazar medianına bərabər' : `Bazar medianından ${Math.abs(d)}% ${d < 0 ? 'ucuz' : 'baha'}`;
  const simQ = new URLSearchParams({ brand: l.brand, model: l.model, year_min: l.year - 1, year_max: l.year + 1 });
  return (
    <div className={'mv mv-' + tone}>
      <div className="mv-title">Bazar qiymətləndirməsi</div>
      <div className="mv-text"><b>{text}</b></div>
      <div className="mv-bar" role="img" aria-label={`${text}. Median ${nf(m.median_azn)} ₼`}>
        <span className="mv-median" style={{ left: '50%' }} />
        <span className="mv-marker" style={{ left: pos + '%' }} />
      </div>
      <div className="mv-scale small muted">
        <span>{nf(lo)} ₼</span><span>median {nf(m.median_azn)} ₼</span><span>{nf(hi)} ₼</span>
      </div>
      <div className="small muted">{m.n} oxşar elan əsasında ({l.model}, {l.year - 1}–{l.year + 1}) · <Link to={'/elanlar?' + simQ}>Oxşar elanlara bax →</Link></div>
    </div>
  );
}

function ShareButton({ title }) {
  const [done, setDone] = useState(false);
  const share = async () => {
    const url = window.location.href;
    if (navigator.share) { try { await navigator.share({ title, url }); return; } catch (e) { if (e?.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(url); setDone(true); setTimeout(() => setDone(false), 2000); } catch { /* ignore */ }
  };
  return (
    <button type="button" className="dt-act" onClick={share} aria-live="polite">
      <Ico n="share" /> {done ? 'Link kopyalandı' : 'Paylaş'}
    </button>
  );
}

function PhoneButton({ phone, shown, onShow, className }) {
  if (shown) return <a className={className} href={'tel:' + phone}><Ico n="phone" /> {fmtPhone(phone)}</a>;
  return <button type="button" className={className} onClick={onShow}><Ico n="phone" /> Nömrəni göstər</button>;
}

const TABS = [['xulase', 'Xülasə'], ['xususiyyetler', 'Xüsusiyyətlər'], ['techizat', 'Təchizat'], ['tarixce', 'Tarixçə'], ['oxsar', 'Oxşar']];

export default function ListingDetail({ fav }) {
  const { id } = useParams();
  const [showPhone, setShowPhone] = useState(false);
  const [idx, setIdx] = useState(0);
  const [full, setFull] = useState(false);
  const swipe = useRef(null);
  const stripRef = useRef(null);
  // keep the active thumbnail visible in the strip
  useEffect(() => { stripRef.current?.querySelector('.gx-thumb.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' }); }, [idx]);
  const [allFeat, setAllFeat] = useState(false);
  const [descOpen, setDescOpen] = useState(false);
  useEffect(() => { setShowPhone(false); setIdx(0); setAllFeat(false); setDescOpen(false); }, [id]);
  const q = useApi(() => api.listing(id), [id]);
  const l = q.data;
  const simM = useApi(() => (l ? api.listings({ brand: l.brand, model: l.model, limit: 9 }) : Promise.resolve(null)), [l?.id]);
  const simB = useApi(() => (l ? api.listings({ brand: l.brand, limit: 9 }) : Promise.resolve(null)), [l?.id]);
  if (q.loading) return <div className="empty">Yüklənir…</div>;
  if (!l) return <div className="empty">{q.error?.status === 404 ? 'Elan tapılmadı.' : 'Xəta: ' + q.error?.message} <Link to="/">Ana səhifə</Link></div>;

  const imgs = l.images || [];
  const cur = imgs.length ? idx % imgs.length : 0;
  const seen = new Set([l.id]);
  const similar = [...(simM.data?.items || []), ...(simB.data?.items || [])].filter((x) => !seen.has(x.id) && seen.add(x.id)).slice(0, 8);
  const features = l.features || [];
  const isFav = fav.favs.includes(l.id);
  const range = l.battery_kwh ? estimateRange(l.model, l.battery_kwh) : null;
  const ev = l.fuel === 'electric';
  const title = `${l.brand} ${l.model}, ${l.year}`;
  const desc = l.description || '';
  const longDesc = desc.length > 400;

  // Spec values link to the listing search with that filter applied (Home reads filters from the URL)
  const F = (params, text) => <Link className="spec-link" to={'/elanlar?' + new URLSearchParams(params)} title="Bu filtrlə bütün elanlar">{text}</Link>;
  const swatch = <span className="swatch" style={{ background: l.color || 'transparent' }} />;
  const colorV = l.color_name ? F({ color: l.color_name }, <>{swatch} {l.color_name}</>) : swatch;
  const motor = ev ? (l.battery_kwh ? `${l.battery_kwh} kWh` : 'Elektrik') : [l.engine_l && `${l.engine_l} L`, l.power_hp && `${l.power_hp} a.g.`].filter(Boolean).join(' · ');
  const low = (t) => (t ? String(t).toLocaleLowerCase('az-AZ') : '');
  const AVAIL = { available: 'Stokda var', order: 'Sifarişlə gətirilir' };
  const diff = l.market?.diff_pct;
  const marketTxt = l.market
    ? `${Math.abs(diff) < 2 ? 'bazar qiymətinə yaxındır' : `bazar ortasından ${String(Math.abs(diff)).replace('.', ',')}% ${diff > 0 ? 'yuxarı' : 'aşağı'}`} (${l.market.n} oxşar elan, orta ${nf(l.market.median_azn)} ₼)`
    : null;
  const power = l.power_hp ? <>{l.power_hp} a.g. <span className="ev-muted">({Math.round(l.power_hp * 0.7355)} kW)</span></> : null;
  // Every stored attribute, grouped; rows without data are left out instead of showing "—"
  const groups = [
    ['Əsas məlumat', [
      ['Marka', F({ brand: l.brand }, l.brand)],
      ['Model', F({ brand: l.brand, model: l.model }, l.model)],
      ['Buraxılış ili', F({ brand: l.brand, model: l.model, year_min: l.year, year_max: l.year }, l.year)],
      ['Ban növü', F({ body: l.body }, bodies[l.body] || l.body)],
      ['Rəng', colorV],
      l.seats && ['Oturacaq sayı', l.seats],
      ['Şəhər', F({ city: l.city }, l.city)],
    ]],
    ['Mühərrik və ötürmə', [
      ['Yanacaq növü', F({ fuel: l.fuel }, fuels[l.fuel] || l.fuel)],
      !ev && l.engine_l && ['Mühərrikin həcmi', `${l.engine_l} L`],
      power && ['Güc', power],
      l.battery_kwh && ['Batareya', `${l.battery_kwh} kWh`],
      range && ['Yürüş məsafəsi', <>{range.min}–{range.max} km <span className="ev-muted">(təxmini)</span></>],
      ['Sürətlər qutusu', F({ gearbox: l.gearbox }, gearboxes[l.gearbox] || l.gearbox)],
      l.drive && ['Ötürücü', drives[l.drive]],
    ]],
    ['Vəziyyət', [
      ['Yürüş', l.is_new && !l.mileage_km ? 'Yeni (sürülməyib)' : fmtKm(l.mileage_km)],
      ['Vəziyyəti', F({ is_new: l.is_new ? '1' : '0' }, l.is_new ? 'Yeni' : 'Sürülmüş')],
      ['Vuruq', l.has_damage ? 'Vuruğu var' : 'Vuruğu yoxdur'],
      ['Rənglənib', l.is_painted ? 'Bəli' : 'Xeyr'],
      l.owners_count != null && ['Sahiblərin sayı', l.owners_count],
      ['VIN-kod', l.vin ? 'Göstərilib' : 'Göstərilməyib'],
    ]],
    ['Qiymət və satış', [
      ['Qiymət', fmtPrice(l) + (l.currency !== 'AZN' ? ` (≈ ${nf(l.price_azn)} ₼)` : '')],
      marketTxt && ['Bazarla müqayisə', marketTxt],
      ['Mövcudluq', AVAIL[l.availability] || AVAIL.available],
      l.for_parts && ['Təyinatı', 'Ehtiyat hissələri üçün'],
      l.market_origin && ['Hansı bazar üçün yığılıb', <>{F({ market: l.market_origin }, l.market_origin)}<span className="ev-tip" tabIndex={0} aria-label={ORIGIN_TIP}>?<span className="ev-tip-body">{ORIGIN_TIP}</span></span></>],
    ]],
  ].map(([t, rows]) => [t, rows.filter(Boolean)]).filter(([, rows]) => rows.length);

  const tiles = [
    ['year', 'Buraxılış ili', l.year],
    ['km', 'Yürüş', l.is_new && !l.mileage_km ? 'Yeni' : fmtKm(l.mileage_km)],
    ...(ev
      ? [l.battery_kwh && ['battery', 'Batareya', `${l.battery_kwh} kWh`], range && ['range', 'Təxmini yürüş məsafəsi', `${range.min}–${range.max} km`], l.power_hp && ['engine', 'Güc', `${l.power_hp} a.g.`]]
      : [motor && ['engine', 'Mühərrik / güc', motor]]),
    ['fuel', 'Yanacaq', fuels[l.fuel] || l.fuel], ['gear', 'Sürətlər qutusu', gearboxes[l.gearbox] || l.gearbox],
    l.drive && ['drive', 'Ötürücü', drives[l.drive]], ['body', 'Ban növü', bodies[l.body] || l.body],
    l.color_name && [null, 'Rəng', <>{swatch} {l.color_name}</>],
    l.seats && [null, 'Oturacaq sayı', l.seats],
    [null, 'Vəziyyət', l.has_damage ? 'Vuruğu var' : 'Vuruğu yoxdur'],
  ].filter(Boolean);
  // short written summary, assembled only from stored data
  const summary = [
    `${title} — ${[low(bodies[l.body]), [low(fuels[l.fuel]), l.power_hp && `${l.power_hp} a.g.`].filter(Boolean).join(' '), l.gearbox && `${low(gearboxes[l.gearbox])} sürətlər qutusu`,
      l.drive && `${low(drives[l.drive])} ötürücü`, l.is_new && !l.mileage_km ? 'yeni' : `yürüş ${fmtKm(l.mileage_km)}`, l.has_damage ? 'vuruğu var' : 'vuruğu yoxdur'].filter(Boolean).join(', ')}.`,
    marketTxt && `Qiymət ${fmtPrice(l)} — ${marketTxt}.`,
    `Yerləşdiyi şəhər: ${l.city}.${l.credit ? ' Kreditlə satış mümkündür.' : ''}${l.barter ? ' Barter qəbul edilir.' : ''}`,
  ].filter(Boolean).join(' ');

  const facts = [
    ['year', l.year], ['km', fmtKm(l.mileage_km)], [ev ? 'battery' : 'engine', motor], ['gear', gearboxes[l.gearbox]], ['city', l.city],
  ].filter(([, v]) => v);
  const shownFeat = allFeat ? features : features.slice(0, 12);

  const panel = (
    <aside className="dp" aria-label="Qiymət və satıcı">
      <div className="dp-price">{fmtPrice(l)}<PriceBadge market={l.market} /></div>
      {l.currency !== 'AZN' && <div className="muted">≈ {nf(l.price_azn)} ₼</div>}
      {(l.credit || l.barter) && (
        <div className="card-tags static">
          {l.credit && <span className="tag tag-new">Kredit</span>}
          {l.barter && <span className="tag tag-vip">Barter</span>}
        </div>
      )}
      <MarketVerdict l={l} />
      <CreditBox l={l} imported={isImported(l)} />
      <div className="dp-actions">
        <button type="button" className={'dt-act' + (isFav ? ' active' : '')} aria-pressed={isFav} onClick={() => fav.toggle(l.id)}>
          <Ico n="heart" /> {isFav ? 'Seçilmişdir' : 'Seçilmişlər'}
        </button>
        <CompareToggle id={l.id} className="dt-act" short />
        <ShareButton title={title} />
      </div>
      <div className="seller">
        <div className={'avatar' + (isImported(l) ? ' avatar-src' : '')} aria-hidden="true">{isImported(l) ? 'T' : sellerName(l)[0]}</div>
        <div><b>{sellerName(l)}</b><div className="muted small">{isImported(l) ? `${l.city} · məlumat turbo.az-dan` : l.city}</div></div>
      </div>
      {!isImported(l) && <ContactSeller listingId={l.id} sellerName={sellerName(l)} />}
      {isImported(l)
        ? <div className="dp-src-note">Satıcının əlaqə nömrəsi turbo.az-dakı elanda göstərilir.</div>
        : <PhoneButton phone={l.seller.phone} shown={showPhone} onShow={() => setShowPhone(true)} className="btn btn-primary block dp-phone" />}
      <TelegramButton label="🔔 Qiymət düşəndə xəbər ver" body={{ kind: 'price', listing_id: l.id }} />
    </aside>
  );

  return (
    <div className="detail dt">
      {full && imgs.length > 0 && <Lightbox imgs={imgs} idx={cur} setIdx={setIdx} onClose={() => setFull(false)} alt={`${l.brand} ${l.model}`} />}
      <nav className="dt-crumbs" aria-label="Naviqasiya">
        <Link to="/elanlar">Elanlar</Link><span aria-hidden="true">›</span>
        <Link to={'/elanlar?' + new URLSearchParams({ brand: l.brand })}>{l.brand}</Link><span aria-hidden="true">›</span>
        <Link to={'/elanlar?' + new URLSearchParams({ brand: l.brand, model: l.model })} aria-current="page">{l.model}</Link>
      </nav>

      <div className="dt-top">
        <header className="dt-head">
          <h1 className="detail-title">{title}</h1>
          <ul className="dt-facts">{facts.map(([i, v]) => <li key={i}><Ico n={i} /> {v}</li>)}</ul>
          <div className="dt-meta small muted">
            Elan №{l.id} · {l.views} baxış · yerləşdirilib: <time dateTime={l.created_at} title={fmtDate(l.created_at)}>{relTime(l.created_at)}</time>
          </div>
        </header>
        <div className="dt-gal">
          <div className={'gallery gx' + (imgs.length ? ' zoomable' : '')}
            onClick={(e) => imgs.length && !e.target.closest('button') && setFull(true)}
            onTouchStart={(e) => { swipe.current = e.touches[0].clientX; }}
            onTouchEnd={(e) => { const dx = e.changedTouches[0].clientX - (swipe.current ?? 0); swipe.current = null;
              if (Math.abs(dx) > 45 && imgs.length > 1) { e.preventDefault(); setIdx(cur + (dx < 0 ? 1 : -1) + imgs.length); } }}>
            {imgs.length > 0 && <div className="gx-blur" style={{ backgroundImage: `url("${thumbUrl(imgs[cur])}")` }} aria-hidden="true" />}
            <div className="gx-main"><CarImage key={imgs[cur]} src={imgs[cur]} alt={`${l.brand} ${l.model} — ${cur + 1}`} color={l.color || undefined} body={l.body} /></div>
            {imgs.length > 0 && <button className="gal-full" onClick={() => setFull(true)} aria-label="Tam ekran">⛶</button>}
            {imgs.length > 1 && (
              <>
                <button className="gal-nav prev" onClick={() => setIdx(cur - 1 + imgs.length)} aria-label="Əvvəlki şəkil">‹</button>
                <button className="gal-nav next" onClick={() => setIdx(cur + 1)} aria-label="Növbəti şəkil">›</button>
                <span className="gal-count">📷 {cur + 1} / {imgs.length}</span>
                <div className="gx-dots" aria-hidden="true">{imgs.slice(0, 12).map((_, i) => <i key={i} className={i === cur % 12 ? 'on' : ''} />)}</div>
              </>
            )}
          </div>
          {imgs.length > 1 && (
            <div className="gx-strip" ref={stripRef}>
              {imgs.slice(0, THUMBS).map((u, i) => {
                const more = i === THUMBS - 1 && imgs.length > THUMBS;
                return (
                  <button key={u} className={'gx-thumb' + (i === cur ? ' on' : '')} aria-current={i === cur} aria-label={more ? `Bütün ${imgs.length} şəkil` : `Şəkil ${i + 1}`}
                    onClick={() => (more ? (setIdx(i), setFull(true)) : setIdx(i))}>
                    <CarImage src={thumbUrl(u)} color={l.color || undefined} body={l.body} />
                    {more && <span className="gx-more">+{imgs.length - THUMBS + 1}</span>}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <div className="dt-side">{panel}</div>
      </div>

      <nav className="dt-tabs" aria-label="Bölmələr">
        {TABS.filter(([k]) => (k !== 'techizat' || features.length) && (k !== 'oxsar' || similar.length)).map(([k, t]) => <a key={k} href={'#' + k} onClick={(e) => { e.preventDefault(); document.getElementById(k)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>{t}</a>)}
      </nav>

      <section id="xulase" className="dt-sec">
        <h2>Xülasə</h2>
        <p className="dt-lead">{summary}</p>
        <div className="dt-tiles">{tiles.map(([i, k, v]) => (
          <div key={k} className="dt-tile">{i ? <Ico n={i} /> : <span className="dt-ico" aria-hidden="true" />}<div><div className="small muted">{k}</div><b>{v}</b></div></div>
        ))}</div>
        {desc && (
          <div className="dt-desc">
            <h3>Təsvir</h3>
            <p className={'desc' + (longDesc && !descOpen ? ' clamped' : '')}>{desc}</p>
            {longDesc && <button type="button" className="link" aria-expanded={descOpen} onClick={() => setDescOpen((v) => !v)}>{descOpen ? 'Daha az' : 'Davamını oxu'}</button>}
          </div>
        )}
      </section>

      <section id="xususiyyetler" className="dt-sec">
        <h2>Xüsusiyyətlər</h2>
        {groups.map(([t, rows]) => (
          <div key={t} className="dt-grp-wrap">
            <h3 className="dt-grp">{t}</h3>
            <dl className="dt-specs">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          </div>
        ))}
        {l.dup_of && (
          <div className="dup-note">
            ⚠ Bu maşın əvvəl də satışa çıxarılıb → <Link to={`/elan/${l.dup_of}`}>#{l.dup_of}</Link>
            {l.dup_price_azn ? <> (son qiyməti: {nf(l.dup_price_azn)} ₼)</> : null}
          </div>
        )}
        {l.vin && (
          <div className="vin-box">
            <div className="vin-row">
              <span className="vin-label">VIN-kod</span>
              <code title="Son 6 simvol göstərilir">{maskVin(l.vin)}</code>
              <button type="button" className="vin-copy" onClick={(e) => { const b = e.currentTarget; navigator.clipboard?.writeText(l.vin).then(() => { b.textContent = '✓ Kopyalandı'; }).catch(() => {}); }}>⧉ Kopyala</button>
            </div>
            <div className="vin-actions">
              <a className="vin-btn primary" href={`https://vpic.nhtsa.dot.gov/decoder/Decoder?VIN=${encodeURIComponent(l.vin)}`} target="_blank" rel="noopener noreferrer">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 12l2 2 4-4" /><circle cx="12" cy="12" r="9" /></svg>
                VIN-i yoxla <small>NHTSA, ABŞ</small>
              </a>
              <a className="vin-btn bidfax" href={`https://bidfax.info/index.php?do=search&subaction=search&story=${encodeURIComponent(l.vin)}`} target="_blank" rel="noopener noreferrer">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17h2l2-6h10l2 6h2" /><circle cx="7.5" cy="17.5" r="1.5" /><circle cx="16.5" cy="17.5" r="1.5" /><path d="M9 7h6" /></svg>
                Bidfax <small>auksion tarixçəsi</small>
              </a>
              <a className="vin-btn" href={`https://www.google.com/search?q=${encodeURIComponent(l.vin)}`} target="_blank" rel="noopener noreferrer">
                <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
                İnternetdə axtar
              </a>
            </div>
            <div className="muted small">💡 Almadan öncə VIN-kodu yoxlayın: ABŞ-dan gələn maşınların auksion şəkilləri, zədə və yürüş tarixçəsi Bidfax-da görünə bilər.</div>
          </div>
        )}
      </section>

      {features.length > 0 && (
        <section id="techizat" className="dt-sec">
          <h2>Təchizat <span className="muted small">({features.length})</span></h2>
          <ul className="dt-feat">{shownFeat.map((x) => <li key={x}><Ico n="check" /> {x}</li>)}</ul>
          {features.length > 12 && (
            <button type="button" className="btn btn-ghost dt-more" aria-expanded={allFeat} onClick={() => setAllFeat((v) => !v)}>
              {allFeat ? 'Daha az göstər' : `Hamısını göstər (${features.length})`}
            </button>
          )}
        </section>
      )}

      <section id="tarixce" className="dt-sec">
        <h2>Tarixçə</h2>
        <PriceHistory points={l.price_history} listing={l} />
        <div className="dt-facts-grid">
          <div><span>📅 Yerləşdirilib</span><b>{fmtDate(l.created_at)}</b><small>{relTime(l.created_at)}</small></div>
          {l.expires_at && (() => {
            const left = Math.ceil((new Date(l.expires_at) - Date.now()) / 864e5);
            return <div><span>⏳ Aktivdir</span><b>{fmtDate(l.expires_at)}-dək</b><small>{left > 0 ? `${left} gün qalıb` : 'bu gün bitir'}</small></div>;
          })()}
          {l.price_history?.length > 1 && (() => {
            const last = l.price_history.reduce((a, b) => (new Date(b.changed_at) > new Date(a.changed_at) ? b : a));
            return <div><span>₼ Son qiymət dəyişikliyi</span><b>{fmtDate(last.changed_at)}</b><small>{relTime(last.changed_at)}</small></div>;
          })()}
          <div><span>👁 Baxış sayı</span><b>{l.views}</b><small>elan №{l.id}</small></div>
        </div>
      </section>

      {similar.length > 0 && (
        <section id="oxsar" className="dt-sec">
          <h2>Oxşar elanlar</h2>
          <div className="grid dt-rail">{similar.map((x) => <CarCard key={x.id} l={x} fav={fav} />)}</div>
        </section>
      )}

      <div className="dt-bottombar" role="region" aria-label="Sürətli əlaqə">
        <div className="dt-bb-price">{fmtPrice(l)}</div>
        {!isImported(l) && <PhoneButton phone={l.seller.phone} shown={showPhone} onShow={() => setShowPhone(true)} className="btn btn-primary dt-bb-call" />}
        <button type="button" className={'icon-btn dt-bb-fav' + (isFav ? ' active' : '')} aria-pressed={isFav} aria-label="Seçilmişlər" onClick={() => fav.toggle(l.id)}><Ico n="heart" /></button>
      </div>
    </div>
  );
}
