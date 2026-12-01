import { Link } from 'react-router-dom';
import CarImage from './CarImage.jsx';
import { usd } from '../data.js';
import { useLotPhotos } from '../photos.js';
import { useWatchlist, countdown } from '../store.js';

export default function LotCard({ lot, now }) {
  const w = useWatchlist(); const photos = useLotPhotos(lot); const on = w.has(lot.id);
  const left = lot.endsAt - now;
  return (
    <Link to={`/lot/${lot.id}`} className="card">
      <div className="card-img">
        <CarImage src={photos[0]} alt={lot.title} color={lot.color} />
        <div className="card-tags">
          <span className={'tag ' + (lot.auction === 'Copart' ? 'tag-copart' : 'tag-iaai')}>{lot.auction}</span>
          {lot.buyNow && <span className="tag tag-buy">Buy now</span>}
          {left > 0 && left < 3600e3 && <span className="tag tag-live">Live soon</span>}
        </div>
        <button className={'fav-btn' + (on ? ' active' : '')} aria-pressed={on} aria-label="Watch"
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); w.toggle(lot.id); }}>{on ? '♥' : '♡'}</button>
        <div className="card-flags">{lot.keys && <span title="Keys">🔑</span>}{lot.runs && <span title="Run & Drive">▶</span>}</div>
      </div>
      <div className="card-body">
        <div className="card-title">{lot.title}</div>
        <div className="card-meta">{lot.odometer.toLocaleString('en-US')} mi · <span className="damage">{lot.damage}</span></div>
        <div className="card-meta">{lot.doc} · Lot #{lot.id}</div>
        <div className="card-bid">
          <div><div className="lbl">Current bid</div><div className="card-price">{usd(lot.bid)}</div></div>
          <div style={{ textAlign: 'right' }}><div className="lbl">Ends in</div>
            <div className={'timer' + (left < 3600e3 ? ' soon' : '')}>{countdown(lot.endsAt, now)}</div></div>
        </div>
        <div className="card-foot">📍 {lot.location}</div>
      </div>
    </Link>
  );
}
