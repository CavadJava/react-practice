import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, formatPrice, timeAgo } from '../api.js';
import { useAsync, useRefData } from '../hooks.js';
import { Grid } from '../components/ListingCard.jsx';
import { ErrorBox } from './Home.jsx';
import NotFound from './NotFound.jsx';

export default function ListingDetail() {
  const { id } = useParams();
  const res = useAsync(() => api.listing(id), [id]);
  const ref = useRefData();
  const [img, setImg] = useState(0);
  const [showPhone, setShowPhone] = useState(false);

  if (res.error?.status === 404) return <NotFound />;
  if (res.error) return <ErrorBox error={res.error} />;
  if (res.loading) return <div className="detail-skeleton shimmer" />;

  const { listing: l, similar } = res.data;
  const cat = ref.data?.categories.find((c) => c.slug === l.category);
  const images = l.images ?? [];

  return (
    <>
      <nav className="breadcrumbs">
        <Link to="/">Ana səhifə</Link> / <Link to={`/elanlar?category=${l.category}`}>{cat?.name ?? l.category}</Link> /{' '}
        <span>{l.title}</span>
      </nav>

      <div className="detail">
        <div className="gallery">
          <div className="gallery__main">
            {images.length ? <img src={images[img]} alt={l.title} /> : <div className="card__noimg">Şəkil yoxdur</div>}
          </div>
          {images.length > 1 && (
            <div className="gallery__thumbs">
              {images.map((src, i) => (
                <button key={src} className={i === img ? 'is-active' : ''} onClick={() => setImg(i)}>
                  <img src={src} alt="" loading="lazy" />
                </button>
              ))}
            </div>
          )}
        </div>

        <aside className="detail__side">
          <div className="panel">
            <div className="detail__price">{formatPrice(l.price)}</div>
            <h1 className="detail__title">{l.title}</h1>
            <div className="seller">
              <div className="avatar">{l.sellerName[0]}</div>
              <div>
                <strong>{l.sellerName}</strong>
                <div className="muted">{l.city}</div>
              </div>
            </div>
            <button className="btn btn--primary btn--block" onClick={() => setShowPhone(true)}>
              {showPhone ? l.sellerPhone : 'Nömrəni göstər'}
            </button>
          </div>
          <dl className="panel specs">
            <dt>Şəhər</dt><dd>{l.city}</dd>
            <dt>Kateqoriya</dt><dd>{cat?.name ?? l.category}</dd>
            <dt>Vəziyyəti</dt><dd>{l.condition === 'new' ? 'Yeni' : 'İşlənmiş'}</dd>
            <dt>Yerləşdirilib</dt><dd>{timeAgo(l.createdAt)}</dd>
            <dt>Baxış</dt><dd>{l.views.toLocaleString('az-AZ')}</dd>
            <dt>Elan №</dt><dd>{l.id}</dd>
          </dl>
        </aside>

        <section className="panel detail__desc">
          <h2>Təsvir</h2>
          <p>{l.description || 'Təsvir əlavə edilməyib.'}</p>
        </section>
      </div>

      {similar.length > 0 && (
        <>
          <div className="section-head"><h2>Oxşar elanlar</h2></div>
          <Grid items={similar} />
        </>
      )}
    </>
  );
}
