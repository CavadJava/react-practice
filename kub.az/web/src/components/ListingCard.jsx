import { Link } from 'react-router-dom';
import { formatPrice, timeAgo } from '../api.js';

export default function ListingCard({ item }) {
  return (
    <Link to={`/elan/${item.id}`} className="card">
      <div className="card__img">
        {item.images?.[0] ? (
          <img src={item.images[0]} alt="" loading="lazy" />
        ) : (
          <div className="card__noimg">Şəkil yoxdur</div>
        )}
        {item.vip && <span className="badge badge--vip">VIP</span>}
        {item.condition === 'new' && <span className="badge badge--new">Yeni</span>}
      </div>
      <div className="card__body">
        <div className="card__price">{formatPrice(item.price)}</div>
        <div className="card__title">{item.title}</div>
        <div className="card__meta">
          {item.city}, {timeAgo(item.createdAt)}
        </div>
      </div>
    </Link>
  );
}

export function CardSkeleton() {
  return (
    <div className="card card--skeleton" aria-hidden="true">
      <div className="card__img shimmer" />
      <div className="card__body">
        <div className="line shimmer" style={{ width: '50%' }} />
        <div className="line shimmer" />
        <div className="line shimmer" style={{ width: '70%' }} />
      </div>
    </div>
  );
}

export function Grid({ items, loading, count = 12 }) {
  return (
    <div className="grid">
      {loading
        ? Array.from({ length: count }, (_, i) => <CardSkeleton key={i} />)
        : items.map((it) => <ListingCard key={it.id} item={it} />)}
    </div>
  );
}
