import { useState } from 'react';
import QuickView from './QuickView.jsx';
import { formatPrice, listingHref } from '../api.js';
import { useFavorites } from '../favorites.js';
import { CompareToggle } from '../pages/Compare.jsx';

// One turbo.az result card (photo, price, specs). `deal` = { pct, median } from deals.js.
export default function LiveCard({ it, deal }) {
  const fav = useFavorites();
  const isFav = fav.has(it.id);
  const [info, setInfo] = useState(false);
  return (
    <>
    <a href={listingHref(it)} target="_blank" rel="noopener noreferrer" className="card">
      <div className="card-img">
        {it.image && <img src={it.image} alt={it.title} className="car-photo" loading="lazy" referrerPolicy="no-referrer" />}
        <div className="card-tags">
          {it.featured && <span className="tag tag-premium">Premium</span>}
          {it.vip && <span className="tag tag-vip">VIP</span>}
          {it.salon && <span className="tag tag-salon">Salon</span>}
        </div>
        <button className="info-btn" aria-label="Ətraflı məlumat" title="Ətraflı məlumat"
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); setInfo(true); }}>i</button>
        <button className={'fav-btn' + (isFav ? ' active' : '')} aria-pressed={isFav} aria-label="Seçilmişlərə əlavə et"
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); fav.toggle(it); }}>{isFav ? '♥' : '♡'}</button>
        <CompareToggle id={it.id} />
        <div className="card-flags">
          {it.loan && <span title="Kredit">%</span>}
          {it.barter && <span title="Barter">⇄</span>}
        </div>
      </div>
      <div className="card-body">
        <div className="card-price">{formatPrice(it.price, it.currency)}
          {deal && <span className="deal-badge" title={`Oxşar elanların medianı: ${formatPrice(deal.median)}`}>−{deal.pct}%</span>}</div>
        <div className="card-title">{it.title}</div>
        <div className="card-meta">{it.attrs}</div>
        <div className="card-foot">{it.location}</div>
      </div>
    </a>
    {info && <QuickView it={it} onClose={() => setInfo(false)} />}
    </>
  );
}
