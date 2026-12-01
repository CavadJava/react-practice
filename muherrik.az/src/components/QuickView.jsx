import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { api, useApi } from '../api.js';
import { bodies, fuels, gearboxes } from '../data/mock.js';
import { fmtPrice, fmtKm } from '../format.js';
import CarImage from './CarImage.jsx';
import PriceBadge from './PriceBadge.jsx';
import './quickview.css';

const DRIVES = { front: 'Ön', rear: 'Arxa', awd: 'Tam (4x4)' };

// Popup with a listing's details without leaving the results (ported from turbo.az/web QuickView).
// `l` is the card data — shown immediately while the full listing (description, features) loads.
export default function QuickView({ l: card, onClose }) {
  const full = useApi(() => api.listing(card.id), [card.id]);
  const l = full.data || card;
  const photos = l.images || [];
  const [i, setI] = useState(0);
  const [zoom, setZoom] = useState(false);
  const touch = useRef(0);
  const step = (d) => setI((x) => (x + d + photos.length) % photos.length);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') { if (zoom) setZoom(false); else onClose(); }
      if (e.key === 'ArrowLeft' && photos.length > 1) step(-1);
      if (e.key === 'ArrowRight' && photos.length > 1) step(1);
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  });

  const specs = [
    ['Şəhər', l.city], ['Buraxılış ili', l.year], ['Yürüş', fmtKm(l.mileage_km)],
    ['Mühərrik', [l.engine_l && `${l.engine_l} L`, l.power_hp && `${l.power_hp} a.g.`, fuels[l.fuel]].filter(Boolean).join(' / ')],
    ['Sürətlər qutusu', gearboxes[l.gearbox]], ['Ötürücü', DRIVES[l.drive]], ['Ban növü', bodies[l.body]],
    ['Rəng', l.color_name], ['Vəziyyəti', l.has_damage ? 'Vuruğu var' : 'Vuruğu yoxdur'], ['VIN', l.vin],
  ].filter(([, v]) => v);

  return createPortal(
    <div className="qv-backdrop" onClick={onClose}>
      <div className="qv" role="dialog" aria-modal="true" aria-label={`${l.brand} ${l.model}`} onClick={(e) => e.stopPropagation()}>
        <button className="qv-close" onClick={onClose} aria-label="Bağla">×</button>

        <div className={'qv-gal' + (zoom ? ' full' : '')}
          onTouchStart={(e) => { touch.current = e.touches[0].clientX; }}
          onTouchEnd={(e) => { const dx = e.changedTouches[0].clientX - touch.current; if (Math.abs(dx) > 40 && photos.length > 1) step(dx < 0 ? 1 : -1); }}>
          {photos[i] ? (
            <div className="qv-stage">
              <div className="qv-bg" style={{ backgroundImage: `url("${photos[i]}")` }} aria-hidden="true" />
              <img key={photos[i]} className="qv-img" src={photos[i]} alt={`${l.brand} ${l.model} — şəkil ${i + 1}`} onClick={() => setZoom(!zoom)} />
            </div>
          ) : (
            <div className="qv-stage"><CarImage alt={`${l.brand} ${l.model}`} color={l.color || undefined} body={l.body} /></div>
          )}
          {photos.length > 1 && (
            <>
              <button className="qv-nav prev" onClick={() => step(-1)} aria-label="Əvvəlki şəkil"><svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6" /></svg></button>
              <button className="qv-nav next" onClick={() => step(1)} aria-label="Növbəti şəkil"><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6" /></svg></button>
            </>
          )}
          {photos.length > 0 && (
            <div className="qv-hud">
              <span className="qv-count">{i + 1} / {photos.length}</span>
              <button className="qv-full" onClick={() => setZoom(!zoom)} aria-label={zoom ? 'Kiçilt' : 'Tam ekran'} title={zoom ? 'Kiçilt (Esc)' : 'Tam ekran'}>
                {zoom ? <svg viewBox="0 0 24 24"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /></svg>
                      : <svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>}
              </button>
            </div>
          )}
          {photos.length > 1 && (
            <div className="qv-thumbs">
              {photos.slice(0, 12).map((u, k) => (
                <button key={u + k} className={k === i ? 'on' : ''} onClick={() => setI(k)} aria-label={`Şəkil ${k + 1}`}><img src={u} alt="" loading="lazy" /></button>
              ))}
            </div>
          )}
        </div>

        <div className="qv-body">
          <div className="qv-price">{fmtPrice(l)} <PriceBadge market={l.market} /></div>
          <h2 className="qv-title">{l.brand} {l.model}, {l.year}</h2>
          <div className="qv-tags">
            {l.is_new && <span className="tag tag-new">Yeni</span>}
            {l.credit && <span className="tag tag-vin">Kredit</span>}
            {l.barter && <span className="tag tag-vip">Barter</span>}
          </div>

          <table className="specs qv-specs"><tbody>{specs.map(([k, v]) => <tr key={k}><td>{k}</td><td>{v}</td></tr>)}</tbody></table>

          {full.loading && !full.data ? <div className="qv-loading">Ətraflı məlumat yüklənir…</div> : full.error ? (
            <div className="qv-loading">Ətraflı məlumat alınmadı.</div>
          ) : (
            <>
              {l.features?.length > 0 && (
                <>
                  <h4>Təchizat</h4>
                  <div className="features">{l.features.map((x) => <span key={x} className="chip">✓ {x}</span>)}</div>
                </>
              )}
              {l.description && (
                <>
                  <h4>Təsvir</h4>
                  <p className="desc qv-desc">{l.description}</p>
                </>
              )}
            </>
          )}

          <div className="qv-actions">
            {l.seller?.name && <span className="muted small">👤 {l.seller.name}</span>}
            <Link to={`/elan/${l.id}`} className="btn btn-primary" onClick={onClose}>Elana keç →</Link>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
