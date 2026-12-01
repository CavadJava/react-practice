import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAsync, useRefData } from '../hooks.js';
import { Grid } from '../components/ListingCard.jsx';

export default function Home() {
  const ref = useRefData();
  const vip = useAsync(() => api.listings({ limit: 12 }), []);
  const popular = useAsync(() => api.listings({ sort: 'popular', limit: 8 }), []);

  return (
    <>
      <section className="categories">
        {(ref.data?.categories ?? Array.from({ length: 10 }, (_, i) => ({ slug: i }))).map((c) => (
          <Link key={c.slug} to={c.name ? `/elanlar?category=${c.slug}` : '#'} className="cat">
            <span className="cat__icon">{c.icon ?? ''}</span>
            <span className="cat__name">{c.name ?? '…'}</span>
            {c.count != null && <span className="cat__count">{c.count}</span>}
          </Link>
        ))}
      </section>

      {vip.error && <ErrorBox error={vip.error} />}

      <SectionHead title="Son elanlar" to="/elanlar" />
      <Grid items={vip.data?.items ?? []} loading={vip.loading} />

      <SectionHead title="Ən çox baxılanlar" to="/elanlar?sort=popular" />
      <Grid items={popular.data?.items ?? []} loading={popular.loading} count={8} />
    </>
  );
}

function SectionHead({ title, to }) {
  return (
    <div className="section-head">
      <h2>{title}</h2>
      <Link to={to}>Hamısına bax →</Link>
    </div>
  );
}

export function ErrorBox({ error }) {
  return (
    <div className="alert">
      Məlumat yüklənmədi: {error.message}. API serverinin işlədiyini yoxlayın.
    </div>
  );
}
