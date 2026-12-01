import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import LotCard from '../components/LotCard.jsx';
import { lots, makes, damages, types, modelsOf } from '../data.js';
import { useNow } from '../store.js';

// URL params mirror bid.cars: ?search-type=filters&status=All&type=Automobile&make=Tesla&model=All&year-from=1900&year-to=2027&auction-type=All
const DEFAULTS = { 'search-type': 'filters', status: 'All', type: 'All', make: 'All', model: 'All', 'year-from': '1900', 'year-to': '2027',
  'auction-type': 'All', damage: 'All', 'price-max': '', q: '', runs: '', 'buy-now': '', clean: '', sort: 'ending' };
const ALWAYS = ['search-type', 'status', 'type', 'make', 'model', 'year-from', 'year-to', 'auction-type'];
const SORTS = [['ending', 'Ending soonest'], ['low', 'Cheapest'], ['high', 'Most expensive'], ['new', 'Newest'], ['miles', 'Lowest mileage']];
const all = (v) => !v || v === 'All';

export default function Search() {
  const now = useNow();
  const [params, setParams] = useSearchParams(); const [open, setOpen] = useState(false);
  const p = Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, params.get(k) ?? DEFAULTS[k]]));
  const update = (patch) => {
    const next = { ...p, ...patch };
    if ('make' in patch) next.model = 'All';
    setParams(Object.fromEntries(Object.entries(next).filter(([k, v]) => v !== '' && (v !== DEFAULTS[k] || ALWAYS.includes(k)))), { replace: true });
  };
  const set = (k) => (e) => update({ [k]: e.target.type === 'checkbox' ? (e.target.checked ? '1' : '') : e.target.value });
  const f = { q: p.q, make: all(p.make) ? '' : p.make, model: all(p.model) ? '' : p.model, auction: all(p['auction-type']) ? '' : p['auction-type'],
    damage: all(p.damage) ? '' : p.damage, yFrom: p['year-from'], yTo: p['year-to'], pMax: p['price-max'],
    runs: !!p.runs, buyNow: !!p['buy-now'], clean: !!p.clean, type: all(p.type) ? '' : p.type, status: p.status };
  const sort = p.sort;
  const reset = () => update({ ...DEFAULTS });

  const list = useMemo(() => {
    const q = f.q.trim().toLowerCase(); const t = Date.now();
    const r = lots.filter((l) =>
      (!q || l.title.toLowerCase().includes(q) || l.vin.toLowerCase().includes(q) || l.id.includes(q)) &&
      (!f.make || l.make === f.make) && (!f.model || l.model === f.model) && (!f.type || l.type === f.type) &&
      (f.status === 'All' || (f.status === 'Active' ? l.endsAt > t : l.endsAt <= t)) && (!f.auction || l.auction === f.auction) && (!f.damage || l.damage === f.damage) &&
      (!f.yFrom || l.year >= +f.yFrom) && (!f.yTo || l.year <= +f.yTo) && (!f.pMax || l.bid <= +f.pMax) &&
      (!f.runs || l.runs) && (!f.buyNow || l.buyNow) && (!f.clean || l.doc === 'Clean'));
    const by = { ending: (a, b) => a.endsAt - b.endsAt, low: (a, b) => a.bid - b.bid, high: (a, b) => b.bid - a.bid, new: (a, b) => b.year - a.year, miles: (a, b) => a.odometer - b.odometer }[sort] || ((a, b) => a.endsAt - b.endsAt);
    return r.sort(by);
  }, [params.toString()]);

  const endingToday = lots.filter((l) => l.endsAt - now < 86400e3 && l.endsAt > now).length;

  // Render helpers (plain functions, not components, so inputs keep focus between renders).
  const pills = (k, opts) => <div className="pills">{opts.map((v) => (
    <button type="button" key={v} className={'pill' + (p[k] === v ? ' on' : '')} onClick={() => update({ [k]: p[k] === v ? DEFAULTS[k] : v })}>
      {v}<span className="pill-n">{lots.filter((l) => ({ 'auction-type': l.auction, status: l.endsAt > now ? 'Active' : 'Ended', type: l.type, model: l.model, damage: l.damage })[k] === v).length}</span>
    </button>))}</div>;
  const group = (title, k, body) => (
    <div className="fgroup" key={title}><div className="fgroup-head"><span>{title}</span>
      {k && p[k] !== DEFAULTS[k] && <button type="button" className="fclear" onClick={() => update({ [k]: DEFAULTS[k] })}>Clear</button>}</div>{body}</div>);

  const chips = [
    ['make', f.make], ['model', f.model], ['type', f.type], ['auction-type', f.auction], ['damage', f.damage],
    ['status', f.status !== 'All' && f.status], ['price-max', f.pMax && `≤ $${f.pMax}`],
    ['year-from', p['year-from'] !== DEFAULTS['year-from'] && `from ${p['year-from']}`], ['year-to', p['year-to'] !== DEFAULTS['year-to'] && `to ${p['year-to']}`],
    ['runs', f.runs && 'Run & Drive'], ['buy-now', f.buyNow && 'Buy now'], ['clean', f.clean && 'Clean title'], ['q', f.q && `“${f.q}”`],
  ].filter(([, v]) => v);

  return (
    <>
      <section className="hero">
        <h1>Buy cars from US auctions</h1>
        <p>Copart & IAAI — <b>{lots.length}</b> lots, bid online and ship worldwide.</p>
        <form className="hsearch" onSubmit={(e) => { e.preventDefault(); document.querySelector('.rhead')?.scrollIntoView({ behavior: 'smooth' }); }}>
          <label className="hsearch-q">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
            <input placeholder="Make, model, VIN or lot number" value={f.q} onChange={set('q')} />
            {f.q && <button type="button" className="x" onClick={() => update({ q: '' })} aria-label="Clear">×</button>}
          </label>
          <select value={p.make} onChange={set('make')}><option value="All">All makes</option>{makes.map((m) => <option key={m}>{m}</option>)}</select>
          <select value={p.model} onChange={set('model')} disabled={!f.make}><option value="All">All models</option>{modelsOf(f.make).map((m) => <option key={m}>{m}</option>)}</select>
          <button className="btn btn-primary hsearch-go">Search</button>
          <button type="button" className="hsearch-filters" onClick={() => setOpen(true)}>Filters{chips.length > 0 && ` · ${chips.length}`}</button>
        </form>
        <div className="brand-chips">{makes.map((m) => (
          <button key={m} type="button" className={'chip' + (f.make === m ? ' active' : '')} onClick={() => update({ make: f.make === m ? 'All' : m })}>
            {m} <span className="chip-n">{lots.filter((l) => l.make === m).length}</span></button>))}</div>
      </section>

      <div className="stats">
        <div className="stat"><b>{lots.length}</b><span className="muted small">Active lots</span></div>
        <div className="stat"><b>{endingToday}</b><span className="muted small">Ending in 24h</span></div>
        <div className="stat"><b>{lots.filter((l) => l.buyNow).length}</b><span className="muted small">Buy it now</span></div>
        <div className="stat"><b>{lots.filter((l) => l.runs).length}</b><span className="muted small">Run & Drive</span></div>
      </div>

      <div className="layout">
        {open && <div className="sheet-backdrop" onClick={() => setOpen(false)} />}
        <aside className={'filters' + (open ? ' sheet-open' : '')}>
          <div className="filters-head"><b>Filters</b>
            <div><button type="button" className="link" onClick={reset}>Reset</button>
              <button type="button" className="sheet-close" onClick={() => setOpen(false)} aria-label="Close">×</button></div></div>
          <div className="filters-body">
            {group('Auction', 'auction-type', pills('auction-type', ['Copart', 'IAAI']))}
            {group('Status', 'status', pills('status', ['Active', 'Ended']))}
            {group('Vehicle type', 'type', pills('type', types))}
            {group('Model', 'model', f.make ? pills('model', modelsOf(f.make)) : <span className="muted small">Choose a make first</span>)}
            {group('Year', null, <div className="range2">
              <input inputMode="numeric" placeholder="From" value={f.yFrom} onChange={set('year-from')} /><span className="muted">–</span>
              <input inputMode="numeric" placeholder="To" value={f.yTo} onChange={set('year-to')} /></div>)}
            {group('Max current bid, $', 'price-max', <input inputMode="numeric" placeholder="Any" value={f.pMax} onChange={set('price-max')} />)}
            {group('Primary damage', 'damage', pills('damage', damages))}
            {group('Options', null, <>
              <label className="check"><input type="checkbox" checked={f.runs} onChange={set('runs')} /> Run & Drive</label>
              <label className="check"><input type="checkbox" checked={f.buyNow} onChange={set('buy-now')} /> Buy it now</label>
              <label className="check"><input type="checkbox" checked={f.clean} onChange={set('clean')} /> Clean title only</label>
            </>)}
          </div>
          <div className="sheet-foot"><button type="button" className="btn btn-primary block" onClick={() => setOpen(false)}>Show {list.length} lots</button></div>
        </aside>

        <section className="results">
          <div className="rhead">
            <div>
              <h2 className="rhead-title">{list.length} <span>{f.make ? `${f.make}${f.model ? ' ' + f.model : ''} lots` : 'lots found'}</span></h2>
              <div className="rhead-sub muted">{endingToday} ending in 24h
                <button type="button" className="btn btn-ghost filters-toggle" onClick={() => setOpen(true)}>Filters</button></div>
            </div>
            {chips.length > 0 && <div className="active-chips">{chips.map(([k, v]) => (
              <button type="button" key={k} className="achip" onClick={() => update({ [k]: DEFAULTS[k] })}>{v}<span>×</span></button>))}
              <button type="button" className="link small" onClick={reset}>Clear all</button></div>}
            <div className="sortbar" role="tablist" aria-label="Sort">{SORTS.map(([v, l]) => (
              <button type="button" key={v} role="tab" aria-selected={sort === v} className={'sort-tab' + (sort === v ? ' on' : '')} onClick={() => update({ sort: v })}>{l}</button>))}</div>
          </div>
          {list.length ? <div className="grid">{list.map((l) => <LotCard key={l.id} lot={l} now={now} />)}</div>
            : <div className="empty">No lots match your filters.</div>}
        </section>
      </div>
    </>
  );
}
