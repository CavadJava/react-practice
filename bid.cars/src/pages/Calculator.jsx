import { useState } from 'react';
import { DESTS, INLAND, fullEstimate, usd } from '../data.js';

export default function Calculator() {
  const [bid, setBid] = useState('8000'); const [state, setState] = useState('NJ');
  const [dest, setDest] = useState('Poti, Georgia'); const [insurance, setIns] = useState(false);
  const e = fullEstimate({ bid: +bid || 0, state, dest, insurance });
  const rows = [['Winning bid', +bid || 0], ['Auction fee', e.fee], [`Inland delivery (${state})`, e.inland], [`Ocean shipping → ${dest}`, e.ocean], ...(insurance ? [['Insurance (1.5%)', e.ins]] : [])];
  return (
    <div className="form-wrap">
      <h1 className="page-title">Delivery cost calculator</h1>
      <div className="calc-grid">
        <div className="seller-box form-grid" style={{ position: 'static', display: 'grid', gap: 12 }}>
          <label>Bid amount ($)<input inputMode="numeric" value={bid} onChange={(ev) => setBid(ev.target.value.replace(/\D/g, ''))} /></label>
          <label>Auction location (state)<select value={state} onChange={(ev) => setState(ev.target.value)}>{Object.keys(INLAND).map((s) => <option key={s}>{s}</option>)}</select></label>
          <label>Destination port<select value={dest} onChange={(ev) => setDest(ev.target.value)}>{Object.keys(DESTS).map((d) => <option key={d}>{d}</option>)}</select></label>
          <label className="check" style={{ flexDirection: 'row' }}><input type="checkbox" checked={insurance} onChange={(ev) => setIns(ev.target.checked)} /> Cargo insurance</label>
        </div>
        <div className="seller-box" style={{ position: 'static' }}>
          {rows.map(([k, v]) => <div key={k} className="promo-row"><span className="muted">{k}</span><span>{usd(v)}</span></div>)}
          <div className="promo-row total"><span>Total to port</span><span>{usd(e.total)}</span></div>
          <p className="muted small">Estimate only. Customs duties and local registration are not included.</p>
        </div>
      </div>
    </div>
  );
}
