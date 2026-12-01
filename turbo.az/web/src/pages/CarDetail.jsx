import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { formatPrice, useCatalog } from '../api.js';
import { useListings } from '../listing.js';
import { CompareToggle } from './Compare.jsx';
import { useFavorites } from '../favorites.js';

// Full turbo.az listing inside the app: gallery, specs, extras, description.
// Small inline stroke icons (same set as Mühərrik.az)
const P = {
  year: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  km: <><path d="M4 18a8 8 0 1 1 16 0" /><path d="M12 18l4-6" /></>,
  engine: <path d="M4 10h3l2-3h6v3h3v7h-3v2H9l-2-3H4z" />,
  fuel: <path d="M5 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h14M15 9h2a2 2 0 0 1 2 2v6a1.5 1.5 0 0 0 3 0V8l-3-3" />,
  battery: <><rect x="2" y="7" width="18" height="10" rx="2" /><path d="M22 11v2M11 9l-2 3h4l-2 3" /></>,
  gear: <><circle cx="6" cy="6" r="2" /><circle cx="12" cy="6" r="2" /><circle cx="18" cy="6" r="2" /><circle cx="6" cy="18" r="2" /><circle cx="12" cy="18" r="2" /><path d="M6 8v10M12 8v10M18 8v4H6" /></>,
  drive: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="2" /><path d="M12 3v7M5 16l5-3M19 16l-5-3" /></>,
  city: <><path d="M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12z" /><circle cx="12" cy="9" r="2.5" /></>,
};
const Ico = ({ n }) => <svg className="dt-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false">{P[n]}</svg>;

// "27.11.2026" -> "bugün" / "dünən" / "3 gün əvvəl"
function relDay(s) {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(s || '');
  if (!m) return s;
  const d = new Date(+m[3], +m[2] - 1, +m[1]);
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - d) / 864e5);
  return days <= 0 ? 'bugün' : days === 1 ? 'dünən' : days < 30 ? `${days} gün əvvəl` : s;
}

export default function CarDetail() {
  const { id } = useParams();
  const l = useListings([id])[id];
  const [i, setI] = useState(0);
  const [zoom, setZoom] = useState(false);
  const fav = useFavorites();
  const cat = useCatalog().data;
  useEffect(() => setI(0), [id]);

  const photos = l?.photos ?? [];
  const step = (d) => setI((x) => (x + d + photos.length) % photos.length);
  useEffect(() => {
    if (!zoom) return;
    const onKey = (e) => { if (e.key === 'Escape') setZoom(false); if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!l) return <div className="gallery skeleton" style={{ marginTop: 20 }} />;
  if (l.error) return <div className="empty" style={{ marginTop: 20 }}>Elan turbo.az-dan alınmadı. <Link to="/autos" className="link">Axtarışa qayıt</Link></div>;

  const mk = cat?.makes.find((m) => m.name === l.make);
  const md = mk?.models.find((m) => m.name === l.model);
  const isEV = /elektr/i.test(l.fuel || '');
  const facts = [
    ['year', l.year],
    ['km', l.km != null && `${l.km.toLocaleString('az-AZ').replace(/,/g, ' ')} km`],
    ['engine', !isEV && l.engineL && `${l.engineL} L${l.hp ? ` · ${l.hp} a.g.` : ''}`],
    [isEV ? 'battery' : 'fuel', l.fuel],
    ['gear', l.gearbox?.replace(/\s*\(.*\)/, '')],
    ['drive', l.drive && `${l.drive} ötürücü`],
    ['city', l.city],
  ].filter(([, v]) => v);

  return (
    <div className="dt">
      <nav className="dt-crumbs" aria-label="Naviqasiya">
        <Link to="/autos">Elanlar</Link><span aria-hidden="true">›</span>
        <Link to={mk ? `/autos?q%5Bmake%5D%5B%5D=${mk.id}` : '/autos'}>{l.make}</Link><span aria-hidden="true">›</span>
        <Link to={mk && md ? `/autos?q%5Bmake%5D%5B%5D=${mk.id}&q%5Bmodel%5D%5B%5D=${md.id}` : '/autos'} aria-current="page">{l.model}</Link>
      </nav>
      <header className="dt-head" style={{ marginBottom: 16 }}>
        <h1 className="detail-title">{l.make} {l.model}, {l.year}</h1>
        <ul className="dt-facts">{facts.map(([i, v]) => <li key={i}><Ico n={i} /> {v}</li>)}</ul>
        <div className="dt-meta small muted">
          Elan №{l.id}{l.views > 0 && ` · ${l.views.toLocaleString('az-AZ').replace(/,/g, ' ')} baxış`}{l.updated && <> · yeniləndi: <time title={l.updated}>{relDay(l.updated)}</time></>}
        </div>
      </header>
      <div className="detail-grid">
        <div>
          <div className="gallery zoomable" onClick={() => photos.length && setZoom(true)}>
            {photos[i] && <img src={photos[i]} alt={l.title} className="car-photo" referrerPolicy="no-referrer" />}
            {photos.length > 1 && (
              <>
                <button className="gal-nav prev" onClick={(e) => { e.stopPropagation(); step(-1); }} aria-label="Əvvəlki">‹</button>
                <button className="gal-nav next" onClick={(e) => { e.stopPropagation(); step(1); }} aria-label="Növbəti">›</button>
                <span className="gal-count">{i + 1} / {photos.length}</span>
              </>
            )}
          </div>
          {photos.length > 1 && (
            <div className="thumbs">
              {photos.map((p, n) => (
                <button key={p} className={'thumb' + (n === i ? ' active' : '')} onClick={() => setI(n)}>
                  <img src={p} alt="" className="car-photo" loading="lazy" referrerPolicy="no-referrer" />
                </button>
              ))}
            </div>
          )}

          <h3 style={{ margin: '24px 0 12px' }}>Xüsusiyyətlər</h3>
          <table className="specs">
            <tbody>
              {(l.specs ?? Object.entries(l.props)).map(([k, v]) => <tr key={k}><td>{k}</td><td>{v}</td></tr>)}
            </tbody>
          </table>

          {l.extras.length > 0 && (
            <>
              <h3>Avadanlıq</h3>
              <div className="features">{l.extras.map((e) => <span key={e} className="chip">✓ {e}</span>)}</div>
            </>
          )}
          {l.description && (
            <>
              <h3>Təsvir</h3>
              <p className="desc" style={{ whiteSpace: 'pre-line' }}>{l.description}</p>
            </>
          )}
        </div>

        <aside className="seller-box">
          <div className="detail-price">{formatPrice(l.price, l.currency)}</div>
          {l.currency !== 'azn' && l.priceAZN && <div className="muted small">≈ {formatPrice(l.priceAZN)}</div>}
          <div className="seller">
            <div className="avatar">{(l.seller || 'T')[0]}</div>
            <div><b>{l.seller || 'Satıcı'}</b><div className="muted small">{l.city}</div></div>
          </div>
          <button className="btn btn-ghost block" onClick={() => fav.toggle({ id, url: l.url, title: l.title, price: l.price, currency: l.currency,
            attrs: [l.year, l.engineL && `${l.engineL} L`, l.km != null && `${l.km.toLocaleString('az-AZ')} km`].filter(Boolean).join(', '),
            location: l.city, image: l.photos?.[0] })}>{fav.has(id) ? '♥ Seçilmişlərdədir' : '♡ Seçilmişlərə əlavə et'}</button>
          <CompareToggle id={id} className="btn btn-ghost block" />
          <a href={l.url} target="_blank" rel="noopener noreferrer" className="btn btn-primary block">Nömrə və əlaqə — turbo.az ↗</a>
          <div className="promo">
            <div className="promo-row"><span className="muted">Elan №</span><b>{l.id}</b></div>
            {l.views > 0 && <div className="promo-row"><span className="muted">Baxış</span><b>{l.views.toLocaleString('az-AZ')}</b></div>}
            {l.updated && <div className="promo-row"><span className="muted">Yeniləndi</span><b>{l.updated}</b></div>}
          </div>
        </aside>
      </div>

      {zoom && (
        <div className="lightbox" onClick={() => setZoom(false)}>
          <img src={photos[i]} alt={l.title} referrerPolicy="no-referrer" onClick={(e) => e.stopPropagation()} />
          <button className="lb-close" onClick={() => setZoom(false)} aria-label="Bağla">×</button>
          {photos.length > 1 && (
            <>
              <button className="gal-nav prev" onClick={(e) => { e.stopPropagation(); step(-1); }} aria-label="Əvvəlki">‹</button>
              <button className="gal-nav next" onClick={(e) => { e.stopPropagation(); step(1); }} aria-label="Növbəti">›</button>
              <span className="gal-count">{i + 1} / {photos.length}</span>
            </>
          )}
        </div>
      )}
    </div>
  );
}
