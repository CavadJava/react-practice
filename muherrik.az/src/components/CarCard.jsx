import { useState } from 'react';
import { Link } from 'react-router-dom';
import QuickView from './QuickView.jsx';
import CarImage, { thumbUrl } from './CarImage.jsx';
import PriceBadge from './PriceBadge.jsx';
import { CompareToggle } from './Compare.jsx';

import { fmtPrice, fmtKm } from '../format.js';
export { fmtPrice, fmtKm };

export default function CarCard({ l, fav }) {
  const isFav = fav.favs.includes(l.id);
  const [qv, setQv] = useState(false);
  return (
    <>
    <Link to={`/elan/${l.id}`} className="card">
      <div className="card-img">
        <CarImage src={l.images?.[0] && thumbUrl(l.images[0])} alt={`${l.brand} ${l.model}`} color={l.color || undefined} body={l.body} />
        <div className="card-tags">
          {l.is_premium && <span className="tag tag-premium">Premium</span>}
          {l.is_vip && <span className="tag tag-vip">VIP</span>}
          {l.is_new && <span className="tag tag-new">Yeni</span>}
          {l.vin && <span className="tag tag-vin" title="Satıcı VIN-kodu göstərib">VIN var</span>}
        </div>
        <CompareToggle id={l.id} />
        <button
          className={'fav-btn' + (isFav ? ' active' : '')}
          onClick={(e) => { e.preventDefault(); fav.toggle(l.id); }}
          aria-label="Seçilmişlərə əlavə et"
        >{isFav ? '♥' : '♡'}</button>
        <button className="qv-btn" onClick={(e) => { e.preventDefault(); e.stopPropagation(); setQv(true); }} aria-label="Tez bax" title="Tez bax">👁<span className="qv-lbl">Tez bax</span></button>
        <div className="card-flags">
          {l.credit && <span title="Kredit">%</span>}
          {l.barter && <span title="Barter">⇄</span>}
        </div>
      </div>
      <div className="card-body">
        <div className="card-price">{fmtPrice(l)}<PriceBadge market={l.market} /></div>
        <div className="card-title">{l.brand} {l.model}</div>
        <div className="card-meta">{l.year}, {l.engine_l ? l.engine_l + ' L' : 'EV'}, {fmtKm(l.mileage_km)}</div>
        <div className="card-foot">{l.city}, {new Date(l.created_at).toLocaleDateString('az-AZ')}</div>
      </div>
    </Link>
    {qv && <QuickView l={l} onClose={() => setQv(false)} />}
    </>
  );
}
