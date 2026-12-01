import LotCard from '../components/LotCard.jsx';
import { getLot } from '../data.js';
import { useNow, useWatchlist } from '../store.js';

export default function Watchlist() {
  const now = useNow(); const w = useWatchlist();
  const items = w.list.map(getLot).filter(Boolean);
  return (
    <>
      <h1 className="page-title">Watchlist</h1>
      {items.length ? <div className="grid">{items.map((l) => <LotCard key={l.id} lot={l} now={now} />)}</div>
        : <div className="empty">No watched lots yet. Tap ♡ on any lot.</div>}
    </>
  );
}
