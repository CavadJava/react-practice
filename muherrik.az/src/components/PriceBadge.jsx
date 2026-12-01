import './priceAnalytics.css';

const fmt = (n) => Math.round(n).toLocaleString('az-AZ').replace(/,/g, ' ');

// market: { median_azn, n, diff_pct } from the API (null when <3 comparables)
export default function PriceBadge({ market }) {
  if (!market) return null;
  const tip = `Bazar medianı: ${fmt(market.median_azn)} ₼ (${market.n} oxşar elan, ${market.diff_pct > 0 ? '+' : ''}${market.diff_pct}%)`;
  if (market.diff_pct <= -7) return <span className="price-badge good" title={tip}>Yaxşı qiymət</span>;
  if (market.diff_pct >= 10) return <span className="price-badge high" title={tip}>Bahalı</span>;
  return null;
}
