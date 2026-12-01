import { Link } from 'react-router-dom';
import { useFavorites } from '../favorites.js';
import LiveCard from '../components/LiveCard.jsx';

export default function Favorites() {
  const fav = useFavorites();
  return (
    <>
      <div className="rhead" style={{ marginTop: 24 }}>
        <div>
          <h2 className="rhead-title">Seçilmişlər <span>{fav.items.length} elan</span></h2>
          <div className="rhead-sub muted">Bu brauzerdə saxlanılır. Qiymət seçdiyiniz anda olduğu kimidir.</div>
        </div>
      </div>
      {fav.items.length ? (
        <>
          <div className="grid">{fav.items.map((it) => <LiveCard key={it.id} it={it} />)}</div>
          <button className="btn btn-ghost" onClick={fav.clear} style={{ marginBottom: 32 }}>Siyahını təmizlə</button>
        </>
      ) : (
        <div className="empty">
          Hələ seçilmiş elan yoxdur — kartdakı ♡ düyməsini basın.
          <div><Link to="/autos" className="btn btn-primary" style={{ marginTop: 12 }}>Elanlara keç</Link></div>
        </div>
      )}
    </>
  );
}
