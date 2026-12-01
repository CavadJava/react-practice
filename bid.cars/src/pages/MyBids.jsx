import { Link } from 'react-router-dom';
import { getLot, usd } from '../data.js';
import { useBids, useNow, countdown } from '../store.js';

export default function MyBids() {
  const b = useBids(); const now = useNow();
  const rows = Object.entries(b.all).map(([id, list]) => ({ lot: getLot(id), top: list[0], count: list.length })).filter((r) => r.lot);
  return (
    <>
      <h1 className="page-title">My bids</h1>
      {rows.length ? (
        <table className="specs bids-table"><thead><tr><td>Lot</td><td>Your max</td><td>Bids</td><td>Status</td></tr></thead>
          <tbody>{rows.map(({ lot, top, count }) => {
            const ended = lot.endsAt <= now;
            return <tr key={lot.id}>
              <td><Link className="link" to={`/lot/${lot.id}`}>{lot.title}</Link><div className="muted small">#{lot.id} · {lot.auction}</div></td>
              <td><b>{usd(top.amt)}</b></td><td>{count}</td>
              <td>{ended ? <span className="status won">Ended</span> : <span className="status live">Leading · {countdown(lot.endsAt, now)}</span>}</td>
            </tr>;
          })}</tbody></table>
      ) : <div className="empty">You haven't placed any bids yet. <Link className="link" to="/">Find a car</Link></div>}
    </>
  );
}
