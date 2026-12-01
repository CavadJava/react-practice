import { Link } from 'react-router-dom';
import { ROTATE_MS, useRail } from '../banners.js';
import { useLayout } from '../layout.js';
import { isPreview } from '../designPreview.js';

// Side ad rails on wide screens: rotating admin banners (📢 Reklam), or the site's own promos when none.
// Admin can hide the rails: Ayarlar → "Kənar reklam sütunları".
export default function AdRail({ side }) {
  const { item, paid, ready, setHover, count } = useRail(side);
  return (
    <aside className={'ad-rail ad-' + side} aria-label="Reklam" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <div className="ad-slot">
        <small className="ad-label">{paid ? 'Reklam' : 'Masinbaz.az'}</small>
        {!ready || !item ? <div className="ad-ph ad-skel" aria-hidden="true" /> : (
          <div className="ad-stage" key={item.id} style={{ '--rot': `${ROTATE_MS}ms` }}>
            {item.house ? <House p={item} /> : <Paid b={item} />}
            {count > 1 && <i className="ad-timer" aria-hidden="true" />}
          </div>
        )}
      </div>
    </aside>
  );
}

function Paid({ b }) {
  const img = <img src={b.image_url} alt={b.title} width="160" height="600" decoding="async" />;
  if (isPreview()) return <div className="ad-banner" title={`${b.title} (önizləmə — klik sayılmır)`}>{img}</div>;
  return b.has_link
    ? <a className="ad-banner" href={`/api/banners/${b.id}/click`} target="_blank" rel="noopener noreferrer sponsored" title={b.title}>{img}</a>
    : <div className="ad-banner">{img}</div>;
}

function House({ p }) {
  const lay = useLayout();
  const text = p.id === 'h-ad' ? `${lay.ad_w} × ${lay.ad_h} · elan səhifələrinin sol və sağ sütunu` : p.text;
  const body = (
    <>
      <span className="ad-h-ic" aria-hidden="true">{p.icon}</span>
      <b>{p.title}</b>
      <span className="ad-h-text">{text}</span>
      {p.cta && <span className="ad-h-cta">{p.cta} →</span>}
    </>
  );
  return p.href
    ? <Link to={p.href} className={'ad-house tone-' + p.tone}>{body}</Link>
    : <div className={'ad-house tone-' + p.tone}>{body}</div>;
}
