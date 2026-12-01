import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { beacon, ROTATE_MS, useTopBanners } from '../banners.js';
import { isPreview } from '../designPreview.js';

// Horizontal ad container placed between /elanlar blocks (🎨 Dizayn → Bloklar). Rotates "top" banners;
// without any, shows the site's own promos. `index` staggers several blocks so they don't show the same item.
export default function AdBlock({ height = 120, index = 0 }) {
  const { items, paid, ready } = useTopBanners();
  const [i, setI] = useState(index);
  const [hover, setHover] = useState(false);
  useEffect(() => {
    if (items.length < 2 || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const t = setInterval(() => { if (!hover && document.visibilityState === 'visible') setI((x) => x + 1); }, ROTATE_MS);
    return () => clearInterval(t);
  }, [items.length, hover]);
  const b = items.length ? items[i % items.length] : null;
  useEffect(() => { beacon(b); }, [b?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!ready || !b) return <div className="adb adb-skel" style={{ height }} aria-hidden="true" />;
  const inner = b.house ? (
    <span className={'adb-house tone-' + b.tone}>
      <span className="adb-ic" aria-hidden="true">{b.icon}</span>
      <span className="adb-txt"><b>{b.title}</b><small>{b.text}</small></span>
      {b.cta && <span className="adb-cta">{b.cta} →</span>}
    </span>
  ) : <img src={b.image_url} alt={b.title} decoding="async" />;
  const box = { style: { height }, onMouseEnter: () => setHover(true), onMouseLeave: () => setHover(false) };
  return (
    <aside className="adb-wrap" aria-label="Reklam">
      <small className="ad-label">{paid ? 'Reklam' : 'Masinbaz.az'}</small>
      <div className="adb-stage" key={b.id}>
        {b.house
          ? (b.href ? <Link className="adb" to={b.href} {...box}>{inner}</Link> : <div className="adb" {...box}>{inner}</div>)
          : isPreview() || !b.has_link
            ? <div className="adb" {...box}>{inner}</div>
            : <a className="adb" href={`/api/banners/${b.id}/click`} target="_blank" rel="noopener noreferrer sponsored" {...box}>{inner}</a>}
      </div>
    </aside>
  );
}
