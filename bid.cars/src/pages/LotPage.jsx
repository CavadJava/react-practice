import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import CarImage from '../components/CarImage.jsx';
import Lightbox from '../components/Lightbox.jsx';
import LotCard from '../components/LotCard.jsx';
import { getLot, usd, estimate, similarLots } from '../data.js';
import { useLotPhotos, fullUrl } from '../photos.js';
import { useNow, useWatchlist, useBids, countdown } from '../store.js';
import '../components/detail.css';

// Lot detail page — layout follows muherrik.az ListingDetail (gallery + strip, sticky side panel, section tabs, bottom bar).
const THUMBS = 8;
const step = (b) => (b < 1000 ? 25 : b < 5000 ? 50 : b < 10000 ? 100 : 250);
const P = {
  year: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  km: <><path d="M4 18a8 8 0 1 1 16 0" /><path d="M12 18l4-6" /></>,
  engine: <path d="M4 10h3l2-3h6v3h3v7h-3v2H9l-2-3H4z" />,
  fuel: <path d="M5 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h14M15 9h2a2 2 0 0 1 2 2v6a1.5 1.5 0 0 0 3 0V8l-3-3" />,
  drive: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="2" /><path d="M12 3v7M5 16l5-3M19 16l-5-3" /></>,
  city: <><path d="M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12z" /><circle cx="12" cy="9" r="2.5" /></>,
  damage: <><path d="M12 3l9 16H3z" /><path d="M12 10v4M12 17v.5" /></>,
  key: <><circle cx="8" cy="15" r="4" /><path d="M11 12l9-9M17 6l3 3" /></>,
  doc: <><path d="M6 3h9l4 4v14H6z" /><path d="M9 12h7M9 16h7" /></>,
  heart: <path d="M12 20s-7-4.5-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.5-9 9-9 9z" />,
  share: <><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></>,
};
const Ico = ({ n }) => <svg className="dt-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false">{P[n]}</svg>;
const TABS = [['summary', 'Summary'], ['specs', 'Specifications'], ['bids', 'Bid history'], ['similar', 'Similar']];
const S = (params) => '/en/search/results?' + new URLSearchParams(params);

function ShareButton({ title }) {
  const [done, setDone] = useState(false);
  const share = async () => {
    const url = window.location.href;
    if (navigator.share) { try { await navigator.share({ title, url }); return; } catch (e) { if (e?.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(url); setDone(true); setTimeout(() => setDone(false), 2000); } catch { /* ignore */ }
  };
  return <button type="button" className="dt-act" onClick={share} aria-live="polite"><Ico n="share" /> {done ? 'Link copied' : 'Share'}</button>;
}

export default function LotPage() {
  const { id } = useParams(); const lot = getLot(id); const now = useNow(); const w = useWatchlist(); const myBids = useBids();
  const [idx, setIdx] = useState(0); const [full, setFull] = useState(false);
  const [max, setMax] = useState(''); const [toast, setToast] = useState('');
  const photos = useLotPhotos(lot);
  const swipe = useRef(null); const stripRef = useRef(null);
  useEffect(() => { setIdx(0); setMax(''); }, [id]);
  useEffect(() => { stripRef.current?.querySelector('.gx-thumb.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' }); }, [idx]);
  const seedHist = useMemo(() => lot ? Array.from({ length: Math.min(6, lot.bids) }, (_, i) => ({
    who: `Bidder ${(+lot.id % 97) + i * 13}`, amt: lot.bid - i * step(lot.bid), t: i * 7 + 2 })) : [], [lot]);
  if (!lot) return <div className="empty" style={{ marginTop: 24 }}>Lot not found. <Link className="link" to="/">Back</Link></div>;

  const mine = myBids.of(lot.id).map((b) => ({ who: 'You', amt: b.amt, t: Math.round((now - b.at) / 60e3), me: true }));
  const hist = [...mine, ...seedHist].sort((a, b) => b.amt - a.amt);
  const cur = hist[0]?.amt ?? lot.bid;
  const ended = lot.endsAt <= now; const min = cur + step(cur);
  const place = (amt) => {
    if (ended || !(amt >= min)) { setToast(`Minimum bid is ${usd(min)}`); setTimeout(() => setToast(''), 2500); return; }
    myBids.add(lot.id, amt); setMax('');
    setToast(`Bid ${usd(amt)} placed`); setTimeout(() => setToast(''), 2500);
  };
  const est = estimate(Math.max(cur, +max || 0));
  const imgs = photos.slice(0, 10); const big = imgs.map(fullUrl);
  const c = imgs.length ? idx % imgs.length : 0;
  const title = `${lot.make} ${lot.model}, ${lot.year}`;
  const mi = `${lot.odometer.toLocaleString('en-US')} mi`;
  const similar = similarLots(lot, 8);
  const watching = w.has(lot.id);
  const swatch = <span className="swatch" style={{ background: lot.color }} />;

  const facts = [['year', lot.year], ['km', mi], ['engine', lot.engine], ['fuel', lot.fuel], ['city', lot.location]];
  const tiles = [
    ['year', 'Year', lot.year], ['km', 'Odometer', mi], ['engine', 'Engine', lot.engine], ['fuel', 'Fuel', lot.fuel],
    ['drive', 'Drive', lot.drive], ['damage', 'Primary damage', <span className="damage">{lot.damage}</span>],
    ['key', 'Keys / Run & Drive', `${lot.keys ? 'Keys' : 'No keys'} · ${lot.runs ? 'Runs' : 'Does not run'}`], ['doc', 'Title', lot.doc],
  ];
  const specs = [
    ['Lot №', lot.id], ['Auction', <Link className="spec-link" to={S({ 'auction-type': lot.auction })}>{lot.auction}</Link>],
    ['Make', <Link className="spec-link" to={S({ make: lot.make })}>{lot.make}</Link>],
    ['Model', <Link className="spec-link" to={S({ make: lot.make, model: lot.model })}>{lot.model}</Link>],
    ['Year', <Link className="spec-link" to={S({ make: lot.make, model: lot.model, 'year-from': lot.year, 'year-to': lot.year })}>{lot.year}</Link>],
    ['Vehicle type', lot.type], ['Odometer', mi], ['Engine', lot.engine], ['Fuel', lot.fuel], ['Drive', lot.drive], ['Color', swatch],
    ['Primary damage', <Link className="spec-link" to={S({ damage: lot.damage })}>{lot.damage}</Link>], ['Secondary damage', lot.secondary],
    ['Title / document', lot.doc], ['Keys', lot.keys ? 'Yes' : 'No'], ['Run & Drive', lot.runs ? 'Yes' : 'No'], ['Location', lot.location],
  ];

  const panel = (
    <aside className="dp bid-box" aria-label="Bidding">
      <div className="muted small">{ended ? 'Auction ended' : 'Auction ends in'}</div>
      <div className="big-timer">{countdown(lot.endsAt, now)}</div>
      <div className="dp-price">{usd(cur)} <span className="muted small">current bid</span></div>
      <div className="card-tags static">
        <span className={'tag ' + (lot.auction === 'Copart' ? 'tag-copart' : 'tag-iaai')}>{lot.auction}</span>
        {lot.buyNow && <span className="tag tag-buy">Buy now {usd(lot.buyNow)}</span>}
        {lot.runs && <span className="tag tag-live">Run & Drive</span>}
      </div>
      <div className="quick-bids">{[0, 2, 5].map((k) => { const a = min + k * step(cur);
        return <button key={k} className="btn btn-ghost" disabled={ended} onClick={() => place(a)}>{usd(a)}</button>; })}</div>
      <div style={{ display: 'flex', gap: 6 }}>
        <input placeholder={`Max bid ≥ ${usd(min)}`} inputMode="numeric" value={max} onChange={(e) => setMax(e.target.value.replace(/\D/g, ''))} />
        <button className="btn btn-primary" disabled={ended} onClick={() => place(+max)}>Bid</button>
      </div>
      {lot.buyNow && <button className="btn btn-primary block" disabled={ended} onClick={() => { setToast('Buy-now request sent'); setTimeout(() => setToast(''), 2500); }}>Buy now for {usd(lot.buyNow)}</button>}
      <div className="dp-actions">
        <button type="button" className={'dt-act' + (watching ? ' active' : '')} aria-pressed={watching} onClick={() => w.toggle(lot.id)}><Ico n="heart" /> {watching ? 'Watching' : 'Watch'}</button>
        <ShareButton title={title} />
      </div>
      <div className="calc">
        <b>Estimated total cost</b>
        <div className="promo-row"><span>Bid</span><span>{usd(Math.max(cur, +max || 0))}</span></div>
        <div className="promo-row"><span>Auction fee</span><span>{usd(est.fee)}</span></div>
        <div className="promo-row"><span>Inland delivery</span><span>{usd(est.inland)}</span></div>
        <div className="promo-row"><span>Ocean shipping</span><span>{usd(est.ocean)}</span></div>
        <div className="promo-row total"><span>Total</span><span>{usd(est.total)}</span></div>
        <Link className="link small" to="/calculator">Detailed calculator →</Link>
      </div>
    </aside>
  );

  return (
    <div className="detail dt">
      {full && big.length > 0 && <Lightbox imgs={big} idx={c} setIdx={setIdx} onClose={() => setFull(false)} alt={title} />}
      <nav className="dt-crumbs" aria-label="Breadcrumbs">
        <Link to="/en/search/results">Search</Link><span aria-hidden="true">›</span>
        <Link to={S({ make: lot.make })}>{lot.make}</Link><span aria-hidden="true">›</span>
        <Link to={S({ make: lot.make, model: lot.model })} aria-current="page">{lot.model}</Link>
      </nav>

      <div className="dt-top">
        <header className="dt-head">
          <h1 className="detail-title">{title}</h1>
          <ul className="dt-facts">{facts.map(([i, v]) => <li key={i}><Ico n={i} /> {v}</li>)}</ul>
          <div className="dt-meta small muted">Lot №{lot.id} · {lot.auction} · {lot.bids + mine.length} bids · VIN <span className="vin">{lot.vin}</span></div>
        </header>
        <div className="dt-gal">
          <div className={'gallery gx' + (imgs.length ? ' zoomable' : '')}
            onClick={(e) => imgs.length && !e.target.closest('button') && setFull(true)}
            onTouchStart={(e) => { swipe.current = e.touches[0].clientX; }}
            onTouchEnd={(e) => { const dx = e.changedTouches[0].clientX - (swipe.current ?? 0); swipe.current = null;
              if (Math.abs(dx) > 45 && imgs.length > 1) { e.preventDefault(); setIdx(c + (dx < 0 ? 1 : -1) + imgs.length); } }}>
            {imgs.length > 0 && <div className="gx-blur" style={{ backgroundImage: `url("${imgs[c]}")` }} aria-hidden="true" />}
            <div className="gx-main"><CarImage key={big[c]} src={big[c]} alt={`${title} — ${c + 1}`} color={lot.color} /></div>
            {imgs.length > 0 && <button className="gal-full" onClick={() => setFull(true)} aria-label="Fullscreen">⛶</button>}
            {imgs.length > 1 && <>
              <button className="gal-nav prev" onClick={() => setIdx(c - 1 + imgs.length)} aria-label="Previous photo">‹</button>
              <button className="gal-nav next" onClick={() => setIdx(c + 1)} aria-label="Next photo">›</button>
              <span className="gal-count">📷 {c + 1} / {imgs.length}</span>
              <div className="gx-dots" aria-hidden="true">{imgs.map((_, i) => <i key={i} className={i === c ? 'on' : ''} />)}</div>
            </>}
          </div>
          {imgs.length > 1 && (
            <div className="gx-strip" ref={stripRef}>
              {imgs.slice(0, THUMBS).map((u, i) => {
                const more = i === THUMBS - 1 && imgs.length > THUMBS;
                return (
                  <button key={u} className={'gx-thumb' + (i === c ? ' on' : '')} aria-current={i === c} aria-label={more ? `All ${imgs.length} photos` : `Photo ${i + 1}`}
                    onClick={() => (more ? (setIdx(i), setFull(true)) : setIdx(i))}>
                    <CarImage src={u} color={lot.color} />
                    {more && <span className="gx-more">+{imgs.length - THUMBS + 1}</span>}
                  </button>
                );
              })}
            </div>
          )}
          {imgs.length > 0 && <div className="muted small" style={{ marginTop: 6 }}>Photos: Wikimedia Commons (model reference, not this exact vehicle)</div>}
        </div>
        <div className="dt-side">{panel}</div>
      </div>

      <nav className="dt-tabs" aria-label="Sections">
        {TABS.filter(([k]) => k !== 'similar' || similar.length).map(([k, t]) => (
          <a key={k} href={'#' + k} onClick={(e) => { e.preventDefault(); document.getElementById(k)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>{t}</a>))}
      </nav>

      <section id="summary" className="dt-sec">
        <h2>Summary</h2>
        <div className="dt-tiles">{tiles.map(([i, k, v]) => <div key={k} className="dt-tile"><Ico n={i} /><div><div className="small muted">{k}</div><b>{v}</b></div></div>)}</div>
      </section>

      <section id="specs" className="dt-sec">
        <h2>Specifications</h2>
        <dl className="dt-specs">{specs.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <div className="vin-box">
          <div className="vin-row">
            <span className="vin-label">VIN</span><code>{lot.vin}</code>
            <button type="button" className="vin-copy" onClick={(e) => { const b = e.currentTarget; navigator.clipboard?.writeText(lot.vin).then(() => { b.textContent = '✓ Copied'; }).catch(() => {}); }}>⧉ Copy</button>
          </div>
          <div className="vin-actions">
            <a className="vin-btn primary" href={`https://vpic.nhtsa.dot.gov/decoder/Decoder?VIN=${encodeURIComponent(lot.vin)}`} target="_blank" rel="noopener noreferrer">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 12l2 2 4-4" /><circle cx="12" cy="12" r="9" /></svg>Decode VIN <small>NHTSA</small></a>
            <a className="vin-btn bidfax" href={`https://bidfax.info/index.php?do=search&subaction=search&story=${encodeURIComponent(lot.vin)}`} target="_blank" rel="noopener noreferrer">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17h2l2-6h10l2 6h2" /><circle cx="7.5" cy="17.5" r="1.5" /><circle cx="16.5" cy="17.5" r="1.5" /><path d="M9 7h6" /></svg>Bidfax <small>VIN history</small></a>
            <a className="vin-btn" href={`https://bidfax.info/${lot.make.toLowerCase().replace(/[^a-z]+/g, '-')}/`} target="_blank" rel="noopener noreferrer">
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>All {lot.make} on Bidfax</a>
            <a className="vin-btn" href={`https://www.google.com/search?q=${encodeURIComponent(lot.vin)}`} target="_blank" rel="noopener noreferrer">
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>Search the web</a>
          </div>
          <div className="muted small">Demo VIN — generated, not a real vehicle.</div>
        </div>
      </section>

      <section id="bids" className="dt-sec">
        <h2>Bid history <span className="muted small">({hist.length})</span></h2>
        {hist.length ? <ul className="history" style={{ maxHeight: 'none' }}>{hist.map((h, i) => (
          <li key={i} className={h.me ? 'me' : ''}><span>{h.who}</span><span>{usd(h.amt)}</span><span className="muted">{h.t ? `${h.t}m ago` : 'now'}</span></li>))}</ul>
          : <p className="muted">No bids yet — be the first.</p>}
      </section>

      {similar.length > 0 && (
        <section id="similar" className="dt-sec">
          <h2>Similar lots</h2>
          <div className="grid dt-rail">{similar.map((l) => <LotCard key={l.id} lot={l} now={now} />)}</div>
        </section>
      )}

      <div className="dt-bottombar" role="region" aria-label="Quick bid">
        <div className="dt-bb-price">{usd(cur)}</div>
        <button className="btn btn-primary dt-bb-call" disabled={ended} onClick={() => place(min)}>Bid {usd(min)}</button>
        <button type="button" className={'icon-btn dt-bb-fav' + (watching ? ' active' : '')} aria-pressed={watching} aria-label="Watch" onClick={() => w.toggle(lot.id)}><Ico n="heart" /></button>
      </div>
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
