import { useEffect, useState } from 'react';
import './priceAnalytics.css';

const fmt = (n) => (n == null ? '—' : Math.round(n).toLocaleString('az-AZ').replace(/,/g, ' ') + ' ₼');

export default function MarketStats() {
  const [brand, setBrand] = useState('Tesla');
  const [st, setSt] = useState({ rows: null, error: null });
  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      fetch('/api/stats/models?' + new URLSearchParams({ brand }))
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.statusText))))
        .then((rows) => alive && setSt({ rows, error: null }))
        .catch((error) => alive && setSt({ rows: null, error }));
    }, 300);
    return () => { alive = false; clearTimeout(t); };
  }, [brand]);
  const rows = st.rows || [];
  const active = rows.reduce((s, r) => s + r.active_count, 0);
  return (
    <div className="market-stats">
      <h1>Bazar dinamikası</h1>
      <label>Marka: <input value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="məs. Tesla" /></label>
      {st.error && <div className="empty">Xəta: {st.error.message}</div>}
      {!st.rows && !st.error && <div className="empty">Yüklənir…</div>}
      {st.rows && (rows.length === 0 ? <div className="empty">Məlumat yoxdur.</div> : (
        <>
          <p className="muted">Cəmi aktiv elan: <b>{active}</b> · Model sayı: <b>{rows.length}</b></p>
          <div className="wrap">
            <table>
              <thead><tr><th>Model</th><th>Aktiv</th><th>Median indi</th><th>30 gün əvvəl</th><th>Dəyişmə</th><th>Satılıb</th><th>Orta satış müddəti</th></tr></thead>
              <tbody>{rows.map((r) => (
                <tr key={r.model}>
                  <td>{r.model}</td>
                  <td>{r.active_count}</td>
                  <td>{fmt(r.median_now_azn)}</td>
                  <td>{fmt(r.median_30d_azn)}</td>
                  <td className={r.change_pct > 0 ? 'up' : r.change_pct < 0 ? 'down' : ''}>{r.change_pct == null ? '—' : (r.change_pct > 0 ? '+' : '') + r.change_pct + '%'}</td>
                  <td>{r.sold_count}</td>
                  <td>{r.avg_days_to_sell == null ? '—' : Math.round(r.avg_days_to_sell) + ' gün'}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </>
      ))}
    </div>
  );
}
