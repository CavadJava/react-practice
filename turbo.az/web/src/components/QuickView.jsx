import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatPrice, listingHref } from '../api.js';
import { useListings } from '../listing.js';

// Popup with a listing's full details (photos, specs, extras, description).
// `it` is the search card, shown immediately while the full listing loads.
export default function QuickView({ it, onClose }) {
  const l = useListings([it.id])[it.id];
  const [i, setI] = useState(0);
  const photos = l?.photos?.length ? l.photos : it.image ? [it.image] : [];
  const step = (d) => setI((x) => (x + d + photos.length) % photos.length);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft' && photos.length > 1) step(-1);
      if (e.key === 'ArrowRight' && photos.length > 1) step(1);
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  });

  return createPortal(
    <div className="qv-backdrop" onClick={onClose}>
      <div className="qv" role="dialog" aria-modal="true" aria-label={it.title} onClick={(e) => e.stopPropagation()}>
        <button className="qv-close" onClick={onClose} aria-label="Bağla">×</button>

        <div className="qv-gal">
          {photos[i] && <img src={photos[i]} alt={it.title} referrerPolicy="no-referrer" />}
          {photos.length > 1 && (
            <>
              <button className="gal-nav prev" onClick={() => step(-1)} aria-label="Əvvəlki">‹</button>
              <button className="gal-nav next" onClick={() => step(1)} aria-label="Növbəti">›</button>
              <span className="gal-count">{i + 1} / {photos.length}</span>
            </>
          )}
        </div>

        <div className="qv-body">
          <div className="qv-price">{formatPrice(it.price, it.currency)}</div>
          <h2 className="qv-title">{l?.title || it.title}</h2>
          <div className="muted small">{it.location}</div>

          {!l ? (
            <div className="qv-loading">Ətraflı məlumat yüklənir…</div>
          ) : l.error ? (
            <div className="qv-loading">Ətraflı məlumat alınmadı. <a className="link" href={listingHref(it)} target="_blank" rel="noopener noreferrer">turbo.az-da bax ↗</a></div>
          ) : (
            <>
              <table className="specs qv-specs">
                <tbody>{(l.specs ?? Object.entries(l.props)).map(([k, v]) => <tr key={k}><td>{k}</td><td>{v}</td></tr>)}</tbody>
              </table>
              {l.extras.length > 0 && (
                <>
                  <h4>Avadanlıq</h4>
                  <div className="features">{l.extras.map((e) => <span key={e} className="chip">✓ {e}</span>)}</div>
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
            <a href={listingHref(it)} target="_blank" rel="noopener noreferrer" className="btn btn-primary">turbo.az-da bax ↗</a>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
