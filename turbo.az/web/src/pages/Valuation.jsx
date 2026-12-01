import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, listingHref, useAsync, useCatalog } from '../api.js';
import LiveCard from '../components/LiveCard.jsx';
import { getList, getOne, setList, setOne, turboQuery } from '../filter.js';

// Shown when /bazar is opened without a choice: Toyota Camry 2018, 150 000 km (one of the most listed cars).
const DEFAULT = { make: '23', model: '273', year: '2018', km: '150000' };
const BASIC = ['make', 'model', 'year', 'km', 'price'];
const fromURL = (sp) => {
  const f = new URLSearchParams();
  for (const k of BASIC) if (sp.get(k)) f.set(k, sp.get(k));
  turboQuery(sp).forEach((v, k) => f.append(k, v)); // advanced filters use turbo.az's own q[...] keys
  return f;
};

const nf = (n) => Math.round(n).toLocaleString('az-AZ').replace(/,/g, ' ');
const azn = (n) => `${nf(n)} ₼`;
const CONF = { high: ['Yüksək etibarlılıq', 'good'], medium: ['Orta etibarlılıq', 'fair'], low: ['Az məlumat — təxmini', 'bad'] };
const PAGE = 12;

// "Bazar qiymətləndirilməsi": fair price for make/model/year/km from comparable turbo.az listings.
export default function Valuation() {
  const c = useCatalog().data;
  const [sp, setSp] = useSearchParams();
  const [form, setForm] = useState(() => fromURL(sp));
  const [more, setMore] = useState(() => [...turboQuery(sp).keys()].length > 0);
  const [band, setBand] = useState(null); // histogram bucket chosen by click
  const [shown, setShown] = useState(PAGE);
  const listRef = useRef(null);

  // no choice yet → open the default example (replace: no extra history entry)
  useEffect(() => {
    if (!sp.get('make')) setSp(new URLSearchParams(DEFAULT), { replace: true });
  }, [sp, setSp]);
  // URL changed (back/forward, nav link, clicks below) → form follows it, list resets
  const spKey = sp.toString();
  useEffect(() => { setForm(fromURL(sp)); setBand(null); setShown(PAGE); }, [spKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const f = (k) => form.get(k) || '';
  const put = (k, v) => setForm((p) => {
    const n = new URLSearchParams(p);
    v ? n.set(k, v) : n.delete(k);
    if (k === 'make') n.delete('model');
    return n;
  });
  const putQ = (fn) => setForm((p) => fn(p)); // for q[...] helpers that return a new URLSearchParams
  const make = c?.makes.find((m) => String(m.id) === f('make'));
  const models = make?.models ?? [];
  const ready = f('make') && f('model') && f('year');
  const submit = (e) => { e.preventDefault(); if (ready) setSp(new URLSearchParams(form)); };
  const go = (patch) => { // change the submitted search directly (clicks on results)
    const n = new URLSearchParams(sp);
    Object.entries(patch).forEach(([k, v]) => (v ? n.set(k, String(v)) : n.delete(k)));
    setSp(n);
  };

  // API query = make/model/year/km + every advanced q[...] filter
  const q = sp.get('make') && sp.get('model') && sp.get('year') ? (() => {
    const n = turboQuery(sp);
    n.set('q[make][]', sp.get('make')); n.set('q[model][]', sp.get('model'));
    n.set('year', sp.get('year')); if (sp.get('km')) n.set('km', sp.get('km'));
    return n.toString();
  })() : '';
  const res = useAsync(() => (q ? api.valuation(q) : Promise.resolve(null)), [q]);
  // never show the previous search's numbers under the new title while loading
  const v = res.loading ? null : res.data;
  const price = +(sp.get('price') || 0);
  const km = +(sp.get('km') || 0);
  const sMake = c?.makes.find((m) => String(m.id) === sp.get('make'));
  const title = sMake ? `${sMake.name} ${sMake.models.find((m) => m.id === sp.get('model'))?.name ?? ''}, ${sp.get('year')}` : '';
  const advCount = [...turboQuery(sp).keys()].length;

  const comps = v ? (band ? v.comps.filter((x) => x.price_azn >= band.lo && x.price_azn < band.hi) : v.comps) : [];
  const toList = () => listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const turboRange = v && (() => { // turbo.az search for the fair range
    const u = new URL(v.turbo_url);
    u.searchParams.set('q[price_from]', v.low); u.searchParams.set('q[price_to]', v.high);
    return u.toString();
  })();
  const cheapest = v?.comps.reduce((a, b) => (b.price_azn < a.price_azn ? b : a), v.comps[0]);
  const dearest = v?.comps.reduce((a, b) => (b.price_azn > a.price_azn ? b : a), v.comps[0]);

  useEffect(() => { document.title = 'Bazar qiymətləndirilməsi — AvtoAxtar'; }, []);

  return (
    <div className="val">
      <section className="hero val-hero">
        <h1>Bazar qiymətləndirilməsi</h1>
        <p>Avtomobilinizin bazar qiymətini turbo.az-dakı oxşar elanlara görə öyrənin</p>
        <form onSubmit={submit}>
          <div className="val-form">
            <select value={f('make')} onChange={(e) => put('make', e.target.value)} aria-label="Marka" required>
              <option value="">Marka</option>
              {c?.makes.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
            <select value={f('model')} onChange={(e) => put('model', e.target.value)} disabled={!f('make')} aria-label="Model" required>
              <option value="">{f('make') ? 'Model' : 'Əvvəl marka'}</option>
              {models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
            <select value={f('year')} onChange={(e) => put('year', e.target.value)} aria-label="Buraxılış ili" required>
              <option value="">İl</option>
              {(c?.years ?? []).map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
            <input inputMode="numeric" placeholder="Yürüş, km" value={f('km')} onChange={(e) => put('km', e.target.value.replace(/\D/g, ''))} aria-label="Yürüş" />
            <input inputMode="numeric" placeholder="Sizin qiymət, ₼" value={f('price')} onChange={(e) => put('price', e.target.value.replace(/\D/g, ''))} aria-label="Qiymət" />
            <button className="btn btn-primary" disabled={!ready}>Qiymətləndir</button>
          </div>

          <button type="button" className="val-more-toggle" onClick={() => setMore(!more)} aria-expanded={more}>
            ⚙️ Ətraflı filtr{advCount > 0 && <span className="badge">{advCount}</span>} {more ? '↑' : '↓'}
          </button>
          {more && (
            <div className="val-adv">
              <Pick label="Yanacaq" k="fuel_type" opts={c?.fuel_type} form={form} putQ={putQ} />
              <Pick label="Sürətlər qutusu" k="transmission" opts={c?.transmission} form={form} putQ={putQ} />
              <Pick label="Ötürücü" k="gear" opts={c?.gear} form={form} putQ={putQ} />
              <Pick label="Ban növü" k="category" opts={c?.categories} form={form} putQ={putQ} />
              <Pick label="Şəhər" k="region" opts={c?.regions} form={form} putQ={putQ} />
              <label className="val-field"><span>Mühərrik, sm³</span>
                <div className="val-pair">
                  {['engine_volume_from', 'engine_volume_to'].map((k, i) => (
                    <select key={k} value={getOne(form, k)} onChange={(e) => putQ((p) => setOne(p, k, e.target.value))} aria-label={k}>
                      <option value="">{i ? 'maks.' : 'min.'}</option>
                      {(c?.engine_volumes ?? []).map((x) => <option key={x} value={x}>{nf(x)}</option>)}
                    </select>
                  ))}
                </div>
              </label>
              <label className="val-field"><span>Vəziyyəti</span>
                <div className="val-chips">
                  {[['used', '0', 'Yeni'], ['used', '1', 'Sürülmüş'], ['crashed', '0', 'Vuruğu yoxdur'], ['painted', '0', 'Rənglənməyib']].map(([k, val, t]) => {
                    const on = getOne(form, k) === val;
                    return <button key={k + val} type="button" className={'pill' + (on ? ' on' : '')} aria-pressed={on}
                      onClick={() => putQ((p) => setOne(p, k, on ? '' : val))}>{t}</button>;
                  })}
                </div>
              </label>
              <div className="val-adv-foot">
                <span className="muted small">Filtrlər oxşar elanları daraldır — çox filtr az elan deməkdir. "Qiymətləndir" basın.</span>
                {advCount > 0 && <button type="button" className="link" onClick={() => { const n = new URLSearchParams(); BASIC.forEach((k) => sp.get(k) && n.set(k, sp.get(k))); setSp(n); }}>Ətraflı filtrləri sıfırla</button>}
              </div>
            </div>
          )}
        </form>
      </section>

      {!q && <div className="empty">Yüklənir…</div>}
      {q && res.loading && <div className="empty">Oxşar elanlar toplanır… (bir neçə saniyə)</div>}
      {q && res.error && <div className="empty">Qiymətləndirmə alınmadı: {res.error.message}</div>}

      {v && v.n < 3 && (
        <div className="empty">
          {title}: kifayət qədər oxşar elan yoxdur ({v.n} tapıldı, ən azı 3 lazımdır).
          {advCount > 0 ? ' Ətraflı filtrləri azaldın' : ' Başqa il və ya model yoxlayın'}.
          {v.by_year.length > 0 && <div className="val-years" style={{ justifyContent: 'center', marginTop: 12 }}>
            {v.by_year.map((y) => <YearBox key={y.year} y={y} on={false} onClick={() => go({ year: y.year })} />)}
          </div>}
        </div>
      )}

      {v && v.n >= 3 && (
        <>
          <div className="val-grid">
            <div className="val-card val-main">
              <div className="val-k">{title}{km > 0 && ` · ${nf(km)} km`}
                <span className={'val-conf val-conf-' + CONF[v.confidence][1]}>{CONF[v.confidence][0]}</span></div>
              <div className="val-est">{azn(v.estimate)}</div>
              <a className="val-range" href={turboRange} target="_blank" rel="noopener noreferrer" title="Bu aralıqdakı elanlar turbo.az-da">
                Ədalətli aralıq: <b>{azn(v.low)} – {azn(v.high)}</b> <span className="muted small">turbo.az-da bax ↗</span>
              </a>
              <div className="muted small">
                {v.n} oxşar elan əsasında ({v.basis === 'year' ? `yalnız ${sp.get('year')} il` : `${sp.get('year') - 1}–${+sp.get('year') + 1} il; ${sp.get('year')} üçün elan azdır`})
                {v.outliers > 0 && <> · {v.outliers} qeyri-adi qiymət nəzərə alınmayıb</>}
                {v.per_10k_km > 0 && <> · hər 10 000 km qiyməti təxminən {azn(v.per_10k_km)} azaldır</>}
                {advCount > 0 && <> · {advCount} ətraflı filtr</>}
              </div>
              {price > 0 && <Verdict price={price} v={v} />}
            </div>

            <div className="val-card">
              <div className="val-stats">
                <Stat k="Median" val={azn(v.median)} onClick={toList} hint="Oxşar elanlara keç" />
                <Stat k="Ən ucuz ↗" val={azn(v.min)} href={cheapest && listingHref(cheapest)} hint="Bu elanı turbo.az-da aç" />
                <Stat k="Ən baha ↗" val={azn(v.max)} href={dearest && listingHref(dearest)} hint="Bu elanı turbo.az-da aç" />
                <Stat k="Oxşar elan" val={v.n} onClick={toList} hint="Oxşar elanlara keç" />
              </div>
              <h3>Qiymət paylanması <span className="muted small">— sütuna klikləyin</span></h3>
              <Histogram v={v} price={price} band={band}
                onPick={(b) => { setBand(band && band.from === b.from ? null : b); setShown(PAGE); setTimeout(toList, 50); }} />
            </div>
          </div>

          {v.by_year.length > 0 && (
            <div className="val-card" style={{ marginTop: 16 }}>
              <h3>İllərə görə median qiymət <span className="muted small">— ili dəyişmək üçün klikləyin</span></h3>
              <div className="val-years">
                {v.by_year.map((y) => (
                  <YearBox key={y.year} y={y} on={String(y.year) === sp.get('year')} onClick={() => go({ year: y.year })} />
                ))}
              </div>
            </div>
          )}

          <div className="rhead" style={{ marginTop: 24 }} ref={listRef}>
            <div>
              <h2 className="rhead-title">Oxşar elanlar <span>{comps.length} elan · yürüşü ən yaxın olanlar əvvəldə</span></h2>
              <div className="rhead-sub">
                {band && <button type="button" className="achip" onClick={() => setBand(null)}>{band.lo ? azn(band.lo) : '…'} – {band.hi === Infinity ? '…' : azn(band.hi)} <span>×</span></button>}
                <a className="link" href={v.turbo_url} target="_blank" rel="noopener noreferrer">Hamısını turbo.az-da gör ↗</a>
              </div>
            </div>
          </div>
          <div className="grid">{comps.slice(0, shown).map((it) => <LiveCard key={it.id} it={it} />)}</div>
          {comps.length > shown && (
            <div className="more"><button className="btn btn-primary more-btn" onClick={() => setShown(shown + PAGE)}>Daha {Math.min(PAGE, comps.length - shown)} elan göstər</button></div>
          )}
        </>
      )}
    </div>
  );
}

function Pick({ label, k, opts = [], form, putQ }) {
  const val = getList(form, k)[0] ?? '';
  return (
    <label className="val-field"><span>{label}</span>
      <select value={val} onChange={(e) => putQ((p) => setList(p, k, e.target.value ? [e.target.value] : []))}>
        <option value="">Hamısı</option>
        {opts.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
    </label>
  );
}

function YearBox({ y, on, onClick }) {
  return (
    <button type="button" className={'val-year' + (on ? ' on' : '')} onClick={onClick} aria-pressed={on}>
      <b>{y.year}</b><span>{azn(y.median)}</span><small className="muted">{y.count} elan</small>
    </button>
  );
}

function Stat({ k, val, onClick, href, hint }) {
  const inner = <><span className="muted small">{k}</span><b>{val}</b></>;
  return href
    ? <a className="val-stat" href={href} target="_blank" rel="noopener noreferrer" title={hint}>{inner}</a>
    : <button type="button" className="val-stat" onClick={onClick} title={hint}>{inner}</button>;
}

// Where the user's price sits against the market (scale: low-25% … high+25%).
function Verdict({ price, v }) {
  const d = Math.round((price / v.estimate - 1) * 100);
  const tone = price < v.low ? 'good' : price > v.high ? 'bad' : 'fair';
  const text = tone === 'good' ? `Bazardan ${Math.abs(d)}% ucuz — sərfəli qiymət`
    : tone === 'bad' ? `Bazardan ${Math.abs(d)}% baha`
    : 'Bazar qiymətinə uyğundur';
  const lo = v.low * 0.75, hi = v.high * 1.25;
  const pos = (x) => Math.min(100, Math.max(0, ((x - lo) / (hi - lo)) * 100));
  return (
    <div className={'mv mv-' + tone} style={{ marginTop: 14 }}>
      <div className="mv-title">Sizin qiymət: {azn(price)}</div>
      <div className="mv-text"><b>{text}</b></div>
      <div className="val-bar">
        <span className="val-band" style={{ left: pos(v.low) + '%', width: pos(v.high) - pos(v.low) + '%' }} />
        <span className="mv-median" style={{ left: pos(v.estimate) + '%' }} />
        <span className="val-marker" style={{ left: pos(price) + '%' }} />
      </div>
      <div className="mv-scale small muted"><span>{azn(lo)}</span><span>təxmini {azn(v.estimate)}</span><span>{azn(hi)}</span></div>
    </div>
  );
}

function Histogram({ v, price, band, onPick }) {
  const max = Math.max(1, ...v.histogram.map((b) => b.count));
  return (
    <div className="val-hist">
      {v.histogram.map((b, i) => {
        const mine = price >= b.from && price < b.to;
        const est = v.estimate >= b.from && v.estimate < b.to;
        const on = band && band.from === b.from;
        return (
          <button type="button" key={b.from} className={'val-col' + (on ? ' on' : '')} disabled={!b.count} // edge bars also hold prices beyond them (server folds P0–P5 / P95–P100 in): open bounds
          onClick={() => onPick({ ...b, lo: i === 0 ? 0 : b.from, hi: i === v.histogram.length - 1 ? Infinity : b.to })}
            title={`${azn(b.from)} – ${azn(b.to)}: ${b.count} elan`} aria-pressed={!!on}>
            <span className="val-n">{b.count || ''}</span>
            <i className={(mine ? 'mine ' : '') + (est ? 'est' : '')} style={{ height: `${(b.count / max) * 100}%` }} />
            <small>{nf(b.from / 1000)}k</small>
          </button>
        );
      })}
    </div>
  );
}
