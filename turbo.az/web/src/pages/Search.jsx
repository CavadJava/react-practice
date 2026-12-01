import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import LiveCard from '../components/LiveCard.jsx';
import { findDeals, DEAL_PCT } from '../deals.js';
import { fold, parseQuery } from '../smartSearch.js';
import { api, LIVE, nameOf, useAsync, useCatalog, useDebounced } from '../api.js';
import { countActive, getList, getOne, parseTurboURL, setList, setOne, toggleList, turboQuery, turboURL } from '../filter.js';

const SORTS = [['', 'Ən yeni'], ['deal', '🔥 Ən sərfəli'], ['price_asc', 'Ucuzdan'], ['price_desc', 'Bahadan'], ['mileage', 'Az yürüş'], ['reg_year', 'Yeni il']];
const PRICE_PRESETS = [['', '20000', '≤ 20k'], ['20000', '40000', '20–40k'], ['40000', '70000', '40–70k'], ['70000', '', '70k +']];
const KM_PRESETS = [['', '1000', 'Yürüşsüz'], ['', '10000', '≤ 10k'], ['', '50000', '≤ 50k'], ['', '100000', '≤ 100k'],
  ['', '150000', '≤ 150k'], ['', '200000', '≤ 200k'], ['200000', '', '200k +']];
const POPULAR_BODIES = ['Sedan', 'Offroader / SUV, 5 qapı', 'Hetçbek, 5 qapı', 'Universal, 5 qapı', 'Liftbek', 'Minivan', 'Kupe', 'Pikap, ikiqat kabin', 'SUV Kupe', 'Furqon'];
const POPULAR_MAKES = ['Mercedes', 'Hyundai', 'LADA (VAZ)', 'Kia', 'Toyota', 'BMW', 'Chevrolet', 'Ford', 'Changan', 'Opel', 'Land Rover', 'Nissan', 'Volkswagen', 'BYD'];
const POPULAR_CITIES = ['Bakı', 'Sumqayıt', 'Gəncə', 'Xırdalan', 'Mingəçevir', 'Şirvan', 'Lənkəran', 'Şəki', 'Quba', 'Naxçıvan'];
// popular names first (in the given order), the rest alphabetically
const sortPopular = (opts = [], top) => [...opts].sort((a, b) => {
  const ia = top.indexOf(a.name), ib = top.indexOf(b.name);
  return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.name.localeCompare(b.name, 'az');
});
const COLOR_HEX = { 1: '#111827', 2: '#ffffff', 3: '#c0c4c8', 4: '#6b7280', 5: '#2563eb', 6: '#dc2626', 7: '#15803d', 8: '#7c4a21', 9: '#d6c29b', 10: '#eab308' };

export default function Search() {
  const [params, setParams] = useSearchParams();
  const c = useCatalog().data;
  const [sheet, setSheet] = useState(false);

  useEffect(() => { document.body.style.overflow = sheet ? 'hidden' : ''; return () => { document.body.style.overflow = ''; }; }, [sheet]);

  const apply = (next) => setParams(next, { replace: true });
  const one = (k) => getOne(params, k);
  const makes = getList(params, 'make');
  const models = c ? c.makes.filter((m) => makes.includes(String(m.id))).flatMap((m) => m.models) : [];
  const active = countActive(params);
  const url = turboURL(params);

  // Results come from turbo.az through our API (only while TURBO_FETCH=1 on the server).
  // "Daha çox göstər" accumulates pages.
  const isVip = params.get('kind') === 'vip';
  const premiumOnly = params.get('only') === 'premium';
  const query = turboQuery(params).toString() + (isVip ? '&kind=vip' : '');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState([]);
  useEffect(() => setPage(1), [query]);
  const res = useAsync(() => (LIVE ? api.live(`${query}&page=${page}`) : Promise.resolve(null)), [query, page]);
  const openTurbo = () => { setSheet(false); window.open(url, '_blank', 'noopener'); };
  useEffect(() => {
    if (!res.data) return;
    setItems((prev) => (res.data.page === 1 ? res.data.items : [...prev, ...res.data.items.filter((x) => !prev.some((y) => y.id === x.id))]));
  }, [res.data]);
  const total = res.data?.total ?? 0;
  // Deals are computed here from the loaded turbo.az results (no DB): a car is a deal when it is
  // ≥7% below the median of ≥3 comparable cars (same model, year ±1) among those results.
  const deals = findDeals(items);
  const dealItems = items.filter((x) => deals.has(x.id)).sort((a, b) => deals.get(b.id).pct - deals.get(a.id).pct);
  // VIP strip: only promoted listings that actually have a photo
  const vip = items.filter((x) => (x.vip || x.featured) && x.image);
  // "Ən sərfəli" is our own sort (turbo.az has none): kept outside q[...] so the turbo.az link stays valid
  const dealSort = params.get('view') === 'deal';
  // Premium has no turbo.az filter: it narrows the loaded results
  // leftover words from "Sözlə axtar" (not a turbo.az filter) narrow the loaded cards
  const words = (params.get('text') || '').split(' ').filter(Boolean);
  const textMatch = (x) => { const h = fold(`${x.title} ${x.attrs} ${x.location}`); return words.every((w) => h.includes(w)); };
  const base = items.filter((x) => (!premiumOnly || x.featured) && (!words.length || textMatch(x)));
  const shown = dealSort ? [...dealItems.filter((x) => base.includes(x)), ...base.filter((x) => !deals.has(x.id))] : base;
  const setFlag = (k, v) => { const n = new URLSearchParams(params); n.get(k) === v ? n.delete(k) : n.set(k, v); apply(n); };
  const sortKey = dealSort ? 'deal' : one('sort');
  const setSort = (k) => {
    const n = setOne(params, 'sort', k === 'deal' ? '' : k);
    k === 'deal' ? n.set('view', 'deal') : n.delete('view');
    apply(n);
  };
  const toList = () => document.querySelector('.rhead')?.scrollIntoView({ behavior: 'smooth' });
  const chips = buildChips(params, c);

  return (
    <>
      <section className="hero">
        <h1>Arzuladığın avtomobili tap</h1>
        <p>{!LIVE ? <>Filtrləri seçin — axtarış birbaşa <b>turbo.az</b>-da açılır</> : res.data ? <><b>{total.toLocaleString('az-AZ')}</b> uyğun elan</> : res.error ? 'Nəticələr alınmadı' : <>Yüklənir…</>}{LIVE && ' · mənbə: turbo.az'}</p>
        <form className="hsearch" onSubmit={(e) => { e.preventDefault(); document.querySelector('.rhead')?.scrollIntoView({ behavior: 'smooth' }); }}>
          <SmartInput catalog={c} onApply={(q) => setParams(q)} />
          <select value={makes[0] ?? ''} onChange={(e) => apply(setList(params, 'make', e.target.value ? [e.target.value] : []))} aria-label="Marka">
            <option value="">Bütün markalar</option>
            {c?.makes.map((m) => <option key={m.id} value={m.id}>{m.name}{m.count ? ` (${m.count})` : ''}</option>)}
          </select>
          <select value={getList(params, 'model')[0] ?? ''} disabled={!makes.length}
            onChange={(e) => apply(setList(params, 'model', e.target.value ? [e.target.value] : []))} aria-label="Model">
            <option value="">{makes.length ? 'Bütün modellər' : 'Əvvəl marka seçin'}</option>
            {models.map((m) => <option key={m.id} value={m.id}>{m.name}{m.count ? ` (${m.count})` : ''}</option>)}
          </select>
          {!LIVE ? <button type="button" className="btn btn-primary hsearch-go" onClick={openTurbo}>turbo.az-da axtar ↗</button> :
          <button type="submit" className="btn btn-primary hsearch-go">{res.data ? `${total.toLocaleString('az-AZ')} elan` : 'Axtar'}</button>}
          <button type="button" className="btn hsearch-filters" onClick={() => setSheet(true)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
            Filtrlər{active > 0 && <span className="badge">{active}</span>}
          </button>
        </form>
        {c && (
          <div className="brand-chips">
            {sortPopular(c.makes, POPULAR_MAKES).slice(0, 14).map((m) => {
              const on = makes.includes(String(m.id));
              return <button key={m.id} className={'chip' + (on ? ' active' : '')} onClick={() => apply(setList(params, 'make', on ? [] : [String(m.id)]))}>{m.name}{m.count > 0 && <span className="chip-n">{m.count}</span>}</button>;
            })}
          </div>
        )}
      </section>

      <div className="layout">
        {sheet && <div className="sheet-backdrop" onClick={() => setSheet(false)} />}
        <aside className={'filters' + (sheet ? ' sheet-open' : '')} aria-label="Filtrlər">
          <div className="filters-head">
            <b>Filtrlər {active > 0 && <span className="badge">{active}</span>}</b>
            <span>
              {active > 0 && <button type="button" className="link" onClick={() => setParams({})}>Hamısını sıfırla</button>}
              <button type="button" className="sheet-close" onClick={() => setSheet(false)} aria-label="Bağla">×</button>
            </span>
          </div>

          {/* Same fields, values and order as turbo.az's own search form */}
          <div className="filters-body">
            <Group title="Sözlə axtar">
              <PanelSearch catalog={c} params={params} onApply={apply} />
            </Group>

            <Group title="Elan növü" active={one('only_shops') === '1' || isVip || premiumOnly}
              onClear={() => { const n = setOne(params, 'only_shops', ''); n.delete('kind'); n.delete('only'); apply(n); }}>
              <div className="pills">
                <button type="button" className={'pill' + (one('only_shops') === '1' ? ' on' : '')} aria-pressed={one('only_shops') === '1'}
                  onClick={() => apply(setOne(params, 'only_shops', one('only_shops') === '1' ? '' : '1'))}>🏢 Salon</button>
                <button type="button" className={'pill' + (isVip ? ' on' : '')} aria-pressed={isVip} onClick={() => setFlag('kind', 'vip')}>⭐ VIP</button>
                {LIVE && <button type="button" className={'pill' + (premiumOnly ? ' on' : '')} aria-pressed={premiumOnly} onClick={() => setFlag('only', 'premium')}>💎 Premium</button>}
              </div>
              {premiumOnly && <p className="muted small" style={{ margin: '8px 0 0' }}>Premium turbo.az filtri deyil: yüklənmiş elanlar arasından seçilir.</p>}
            </Group>

            <Group title="Marka" active={makes.length > 0} onClear={() => apply(setList(params, 'make', []))}>
              <select value={makes[0] ?? ''} onChange={(e) => apply(setList(params, 'make', e.target.value ? [e.target.value] : []))} aria-label="Marka">
                <option value="">Bütün markalar</option>
                {c?.makes.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </Group>

            {models.length > 0 && (
              <ListGroup title="Model" k="model" opts={models} limit={12} params={params} apply={apply} />
            )}

            <Seg value={one('used')} onChange={(v) => apply(setOne(params, 'used', v))} items={[['', 'Hamısı'], ['0', 'Yeni'], ['1', 'Sürülmüş']]} />

            <Group title="Şəhər" active={getList(params, 'region').length > 0} onClear={() => apply(setList(params, 'region', []))}>
              <select value="" onChange={(e) => e.target.value && apply(toggleList(params, 'region', e.target.value))} aria-label="Şəhər">
                <option value="">{getList(params, 'region').length ? '+ şəhər əlavə et' : 'Bütün şəhərlər'}</option>
                {sortPopular(c?.regions, POPULAR_CITIES).filter((o) => !getList(params, 'region').includes(String(o.id)))
                  .map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
              {getList(params, 'region').length > 0 && (
                <div className="pills" style={{ marginTop: 8 }}>
                  {getList(params, 'region').map((id) => (
                    <button key={id} type="button" className="pill on" onClick={() => apply(toggleList(params, 'region', id))}>{nameOf(c?.regions, id)} ×</button>
                  ))}
                </div>
              )}
            </Group>

            <Group title="Qiymət" active={!!(one('price_from') || one('price_to'))}
              onClear={() => apply(setOne(setOne(params, 'price_from', ''), 'price_to', ''))}>
              <div className="range2" style={{ gridTemplateColumns: 'minmax(0,1fr) auto minmax(0,1fr) 72px' }}>
                <NumInput k="price_from" placeholder="min." params={params} apply={apply} />
                <span>–</span>
                <NumInput k="price_to" placeholder="maks." params={params} apply={apply} />
                <select value={one('currency')} onChange={(e) => apply(setOne(params, 'currency', e.target.value))} aria-label="Valyuta">
                  <option value="">AZN</option><option value="usd">USD</option><option value="eur">EUR</option>
                </select>
              </div>
              <PresetPills params={params} apply={apply} from="price_from" to="price_to" presets={PRICE_PRESETS} />
              <div style={{ height: 8 }} />
              <Toggles params={params} apply={apply} items={[['loan', '1', 'Kredit'], ['barter', '1', 'Barter']]} />
            </Group>

            <ListGroup title="Ban növü" k="category" opts={sortPopular(c?.categories, POPULAR_BODIES)} limit={8} params={params} apply={apply} />

            <Group title="Buraxılış ili" active={!!(one('year_from') || one('year_to'))}
              onClear={() => apply(setOne(setOne(params, 'year_from', ''), 'year_to', ''))}>
              <SelectRange from="year_from" to="year_to" values={c?.years} params={params} apply={apply} ph={['min.', 'maks.']} />
            </Group>

            <Group title="Rəng" active={getList(params, 'color').length > 0} onClear={() => apply(setList(params, 'color', []))}>
              <div className="swatches">
                {(c?.colors ?? []).map((o) => {
                  const on = getList(params, 'color').includes(String(o.id));
                  return (
                    <button key={o.id} type="button" className={'swatch-btn' + (on ? ' on' : '')} aria-pressed={on} title={o.name} aria-label={o.name}
                      onClick={() => apply(toggleList(params, 'color', String(o.id)))}>
                      <span className="swatch-dot" style={{ background: o.hex || COLOR_HEX[o.id] }}>{on && '✓'}</span>
                    </button>
                  );
                })}
              </div>
            </Group>

            <ListGroup title="Yanacaq növü" k="fuel_type" opts={c?.fuel_type} params={params} apply={apply} />
            <ListGroup title="Ötürücü" k="gear" opts={c?.gear} params={params} apply={apply} />
            <ListGroup title="Sürətlər qutusu" k="transmission" opts={c?.transmission} params={params} apply={apply} />

            <Group title="Mühərrikin həcmi, sm³" active={!!(one('engine_volume_from') || one('engine_volume_to'))}
              onClear={() => apply(setOne(setOne(params, 'engine_volume_from', ''), 'engine_volume_to', ''))}>
              <SelectRange from="engine_volume_from" to="engine_volume_to" values={c?.engine_volumes} params={params} apply={apply} ph={['min.', 'maks.']} asc />
            </Group>

            <Group title="Güc, a.g." active={!!(one('power_from') || one('power_to'))}
              onClear={() => apply(setOne(setOne(params, 'power_from', ''), 'power_to', ''))}>
              <RangeInputs from="power_from" to="power_to" params={params} apply={apply} ph={['min.', 'maks.']} />
            </Group>

            <Group title="Yürüş, km" active={!!(one('mileage_from') || one('mileage_to'))}
              onClear={() => apply(setOne(setOne(params, 'mileage_from', ''), 'mileage_to', ''))}>
              <RangeInputs from="mileage_from" to="mileage_to" params={params} apply={apply} ph={['min.', 'maks.']} />
              <PresetPills params={params} apply={apply} from="mileage_from" to="mileage_to" presets={KM_PRESETS} />
            </Group>

            <Group title="Satıcı">
              <Seg value={one('only_shops')} onChange={(v) => apply(setOne(params, 'only_shops', v))} items={[['', 'Hamısı'], ['1', 'Dilerlər'], ['0', 'Şəxsi']]} />
            </Group>

            <ListGroup title="Yerlərin sayı" k="seats_count" opts={c?.seats_count} params={params} apply={apply} />
            <ListGroup title="Hansı bazar üçün yığılıb" k="market" opts={c?.market} params={params} apply={apply} />

            <Group title="Vəziyyəti">
              <Toggles params={params} apply={apply}
                items={[['crashed', '0', 'Vuruğu yoxdur'], ['painted', '0', 'Rənglənməyib'], ['for_spare_parts', '1', 'Yalnız qəzalı avtomobillər']]} />
            </Group>

            <ListGroup title="Avtomobilin təchizatı" k="extras" opts={c?.extras} limit={8} params={params} apply={apply} />

            <Group title="Mövcudluq">
              <Seg value={one('availability_status')} onChange={(v) => apply(setOne(params, 'availability_status', v))}
                items={[['', 'Hamısı'], ['available', 'Satışdadır'], ['order', 'Sifarişlə']]} />
            </Group>
          </div>

          <div className="sheet-foot">
            <button type="button" className="btn btn-primary block" onClick={() => (LIVE ? setSheet(false) : openTurbo())}>{!LIVE ? 'turbo.az-da axtar ↗' : res.loading ? 'Yüklənir…' : `${total.toLocaleString('az-AZ')} elanı göstər`}</button>
          </div>
        </aside>

        <section className="results">
          <div className="go-card">
            <div className="go-card-head">
              <div>
                <h2 className="rhead-title">{active ? <>{active} <span>filtr seçilib</span></> : <span style={{ fontSize: 22, color: 'var(--text)' }}>Bütün avtomobillər</span>}</h2>
                <p className="muted small">{LIVE ? 'Elanlar turbo.az-dan götürülür; tam elan və əlaqə üçün turbo.az-a keçin.' : 'Filtrləri seçin — axtarış turbo.az-da, yeni pəncərədə açılır.'}</p>
              </div>
            </div>

            {chips.length > 0 && (
              <div className="active-chips">
                {chips.map(([key, label, clear]) => (
                  <button key={key} className="achip" onClick={() => apply(clear)}>{label} <span>×</span></button>
                ))}
                <button className="link small" onClick={() => setParams({})}>Hamısını sıfırla</button>
              </div>
            )}

            {!LIVE && (
              <a className="btn btn-primary go-btn" href={url} target="_blank" rel="noopener">
                turbo.az-da {active ? 'bu filtrlərlə ' : ''}axtar ↗
              </a>
            )}
          </div>
          {LIVE && <>

          {page === 1 && (dealItems.length > 0 || vip.length > 0) && (
            <div className="rails" style={{ marginTop: 18 }}>
              {dealItems.length > 0 && (
                <Rail icon="🔥" title="Bazardan ucuz" items={dealItems} deals={deals}
                  sub={`${dealItems.length} elan oxşar elanların medianından ≥${DEAL_PCT}% ucuzdur`}
                  action={!dealSort ? { label: 'Hamısı →', on: () => { setSort('deal'); toList(); } } : null} />
              )}
              {vip.length > 0 && <Rail icon="⭐" title="VIP" sub="Önə çıxarılmış elanlar" items={vip} deals={deals} compact />}
            </div>
          )}

          <div className="rhead" style={{ marginTop: 18 }}>
            <div>
              <h2 className="rhead-title">{premiumOnly ? shown.length.toLocaleString('az-AZ') : `${res.data?.approx ? '≈ ' : ''}${total.toLocaleString('az-AZ')}`} <span>{premiumOnly ? 'premium elan (yüklənmişlər arasında)' : isVip ? 'VIP elan' : 'elan'}</span></h2>
              <div className="rhead-sub">
                {dealItems.length > 0 && <button type="button" className="insight" onClick={() => setSort('deal')}>🔥 {dealItems.length} sərfəli təklif</button>}
                {chips.length > 0 && <span className="muted">{chips.length} filtr aktivdir</span>}
              </div>
            </div>
            <div className="sortbar" role="tablist" aria-label="Sıralama">
              {SORTS.map(([k, t]) => (
                <button key={k} role="tab" aria-selected={sortKey === k} className={'sort-tab' + (sortKey === k ? ' on' : '')}
                  onClick={() => setSort(k)}>{t}</button>
              ))}
            </div>
          </div>

          {res.error ? (
            <div className="empty">Nəticələr alınmadı: {res.error.message}</div>
          ) : res.loading && !items.length ? (
            <div className="grid">{Array.from({ length: 8 }, (_, i) => <div key={i} className="card skeleton" />)}</div>
          ) : items.length ? (
            <div className={'grid' + (res.loading && page === 1 ? ' dim' : '')}>{shown.map((it) => <LiveCard key={it.id} it={it} deal={deals.get(it.id)} />)}</div>
          ) : (
            <div className="empty">Bu filtrlərə uyğun elan tapılmadı 🚗💨</div>
          )}

          {items.length > 0 && (
            <div className="more">
              <div className="more-bar"><i style={{ width: `${Math.min(100, (items.length / Math.max(total, 1)) * 100)}%` }} /></div>
              <div className="more-text">{items.length.toLocaleString('az-AZ')} / {total.toLocaleString('az-AZ')} elan göstərilir</div>
              {res.data && page < res.data.pages && (
                <button className="btn btn-primary more-btn" disabled={res.loading} onClick={() => setPage(page + 1)}>
                  {res.loading ? 'Yüklənir…' : 'Daha çox elan göstər'}
                </button>
              )}
            </div>
          )}
          </>}
        </section>
      </div>
    </>
  );
}

function buildChips(params, c) {
  const out = [];
  const names = { region: c?.regions, category: c?.categories, color: c?.colors, fuel_type: c?.fuel_type, gear: c?.gear,
    transmission: c?.transmission, seats_count: c?.seats_count, market: c?.market, extras: c?.extras,
    make: c?.makes, model: c?.makes.flatMap((m) => m.models) };
  for (const [k, opts] of Object.entries(names)) {
    for (const id of getList(params, k)) out.push([`${k}-${id}`, nameOf(opts, id), toggleList(params, k, id)]);
  }
  const ranges = [['price', 'Qiymət'], ['year', 'İl'], ['mileage', 'Yürüş'], ['engine_volume', 'Həcm'], ['power', 'Güc']];
  for (const [k, t] of ranges) {
    const a = getOne(params, `${k}_from`), b = getOne(params, `${k}_to`);
    if (a || b) out.push([k, `${t}: ${a || '…'} – ${b || '…'}`, setOne(setOne(params, `${k}_from`, ''), `${k}_to`, '')]);
  }
  const flags = { used: { 0: 'Yeni', 1: 'Sürülmüş' }, only_shops: { 1: '🏢 Salon', 0: 'Şəxsi' }, crashed: { 0: 'Vuruğu yoxdur' },
    painted: { 0: 'Rənglənməyib' }, loan: { 1: 'Kredit' }, barter: { 1: 'Barter' }, for_spare_parts: { 1: 'Yalnız qəzalı' },
    availability_status: { available: 'Satışdadır', order: 'Sifarişlə' } };
  for (const [k, m] of Object.entries(flags)) {
    const v = getOne(params, k);
    if (v && m[v]) out.push([k, m[v], setOne(params, k, '')]);
  }
  if (params.get('text')) { const n = new URLSearchParams(params); n.delete('text'); out.push(['text', `“${params.get('text')}”`, n]); }
  if (params.get('kind') === 'vip') { const n = new URLSearchParams(params); n.delete('kind'); out.push(['kind', '⭐ VIP', n]); }
  if (params.get('only') === 'premium') { const n = new URLSearchParams(params); n.delete('only'); out.push(['only', '💎 Premium', n]); }
  return out;
}

function Rail({ icon, title, sub, items, deals, action, compact }) {
  const ref = useRef(null);
  const by = (d) => ref.current?.scrollBy({ left: d * ref.current.clientWidth * 0.85, behavior: 'smooth' });
  return (
    <section className={'rail' + (compact ? ' compact' : '')}>
      <div className="rail-head">
        <div><h3>{icon} {title}</h3>{sub && <p>{sub}</p>}</div>
        <div className="rail-ctrl">
          {action && <button type="button" className="link" onClick={action.on}>{action.label}</button>}
          <button type="button" onClick={() => by(-1)} aria-label="Geri">‹</button>
          <button type="button" onClick={() => by(1)} aria-label="İrəli">›</button>
        </div>
      </div>
      <div className="rail-track" ref={ref}>
        {items.map((it) => <div className="rail-item" key={it.id}><LiveCard it={it} deal={deals?.get(it.id)} /></div>)}
      </div>
    </section>
  );
}

function Group({ title, children, onClear, active }) {
  return (
    <div className="fgroup">
      <div className="fgroup-head"><span>{title}</span>{active && <button type="button" className="fclear" onClick={onClear}>Təmizlə</button>}</div>
      {children}
    </div>
  );
}

function Seg({ value, onChange, items }) {
  return (
    <div className="seg">
      {items.map(([v, t]) => <button type="button" key={v} className={value === v ? 'active' : ''} onClick={() => onChange(v)}>{t}</button>)}
    </div>
  );
}

function MultiPills({ k, opts = [], params, apply }) {
  const vals = getList(params, k);
  return (
    <div className="pills">
      {opts.map((o) => {
        const id = String(o.id), on = vals.includes(id);
        return <button type="button" key={id} className={'pill' + (on ? ' on' : '')} aria-pressed={on} onClick={() => apply(toggleList(params, k, id))}>{o.name}{o.count > 0 && <span className="pill-n">{o.count}</span>}</button>;
      })}
    </div>
  );
}

function ListGroup({ title, k, opts = [], params, apply, limit }) {
  const vals = getList(params, k);
  const [all, setAll] = useState(false);
  const n = vals.length;
  // with a limit: show the first `limit` options plus any selected ones beyond it
  const visible = !limit || all ? opts : opts.filter((o, i) => i < limit || vals.includes(String(o.id)));
  return (
    <Group title={n ? `${title} (${n})` : title} active={n > 0} onClear={() => apply(setList(params, k, []))}>
      <MultiPills k={k} opts={visible} params={params} apply={apply} />
      {limit && opts.length > limit && (
        <button type="button" className="fmore-toggle" onClick={() => setAll(!all)}>
          {all ? 'Daha az göstər' : `Hamısı (${opts.length}) ↓`}
        </button>
      )}
    </Group>
  );
}

/** Checkbox-style pills: on = param set to `v`, off = param removed (turbo.az semantics). */
function Toggles({ items, params, apply }) {
  return (
    <div className="pills">
      {items.map(([k, v, t]) => {
        const on = getOne(params, k) === v;
        return <button key={k} type="button" className={'pill' + (on ? ' on' : '')} aria-pressed={on}
          onClick={() => apply(setOne(params, k, on ? '' : v))}>{on ? '✓ ' : ''}{t}</button>;
      })}
    </div>
  );
}

/** turbo.az-style min/max dropdowns over a fixed list of values. */
function SelectRange({ from, to, values = [], params, apply, ph, asc }) {
  const a = getOne(params, from), b = getOne(params, to);
  const vals = asc ? [...values].sort((x, y) => x - y) : values;
  // years stay plain (2021); sm³ values get a thousands space (1 600)
  const fmt = (v) => (asc ? v.toLocaleString('az-AZ').replace(/,/g, ' ') : String(v));
  return (
    <div className="range2">
      <select value={a} onChange={(e) => apply(setOne(params, from, e.target.value))} aria-label={ph[0]}>
        <option value="">{ph[0]}</option>
        {vals.map((v) => <option key={v} value={v} disabled={b !== '' && v > +b}>{fmt(v)}</option>)}
      </select>
      <span>–</span>
      <select value={b} onChange={(e) => apply(setOne(params, to, e.target.value))} aria-label={ph[1]}>
        <option value="">{ph[1]}</option>
        {vals.map((v) => <option key={v} value={v} disabled={a !== '' && v < +a}>{fmt(v)}</option>)}
      </select>
    </div>
  );
}

function PresetPills({ params, apply, from, to, presets }) {
  const a0 = getOne(params, from), b0 = getOne(params, to);
  return (
    <div className="pills">
      {presets.map(([a, b, t]) => {
        const on = a0 === a && b0 === b;
        return <button type="button" key={t} className={'pill' + (on ? ' on' : '')} aria-pressed={on}
          onClick={() => apply(setOne(setOne(params, from, on ? '' : a), to, on ? '' : b))}>{t}</button>;
      })}
    </div>
  );
}

/** Number input that writes to the URL after a short debounce. */
function NumInput({ k, placeholder, params, apply }) {
  const ext = getOne(params, k);
  const [v, setV] = useState(ext);
  useEffect(() => setV(ext), [ext]);
  const d = useDebounced(v);
  useEffect(() => {
    if (d !== ext) apply(setOne(params, k, d));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d]);
  return <input inputMode="numeric" placeholder={placeholder} value={v} onChange={(e) => setV(e.target.value.replace(/\D/g, ''))} aria-label={placeholder} />;
}

function RangeInputs({ from, to, params, apply, ph = ['min', 'maks'] }) {
  return (
    <div className="range2">
      <NumInput k={from} placeholder={ph[0]} params={params} apply={apply} />
      <span>–</span>
      <NumInput k={to} placeholder={ph[1]} params={params} apply={apply} />
    </div>
  );
}

/** Hero search box: paste a turbo.az link to load its filters. */
/** Filter-panel text search: recognised words become turbo.az filters (merged into the
 *  current ones), the rest becomes a text filter over the listed cards. */
function PanelSearch({ catalog, params, onApply }) {
  const [v, setV] = useState('');
  const r = v.trim().length > 1 ? parseQuery(v, catalog) : null;
  const go = () => {
    if (!r || (!r.params.length && !r.rest.length)) return;
    let n = new URLSearchParams(params);
    for (const [k, val] of r.params) {
      if (k === 'q[make][]') { n.delete('q[make][]'); n.delete('q[model][]'); }
      if (k === 'q[model][]') n.delete('q[model][]');
      if (k.endsWith('[]')) { if (!n.getAll(k).includes(val)) n.append(k, val); } else n.set(k, val);
    }
    r.rest.length ? n.set('text', r.rest.join(' ')) : n.delete('text');
    n.delete('page');
    setV('');
    onApply(n);
  };
  return (
    <div className="psearch">
      <div className="psearch-row">
        <input value={v} onChange={(e) => setV(e.target.value)} placeholder="məs. Camry 2018 Bakı dəri salon"
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } }} aria-label="Sözlə axtar" />
        <button type="button" className="btn btn-primary" onClick={go} disabled={!r || (!r.params.length && !r.rest.length)} aria-label="Tətbiq et">↵</button>
      </div>
      {r && (r.used.length > 0 || r.rest.length > 0) && (
        <div className="psearch-preview">
          {r.used.map((u) => <span key={u} className="pill on">{u}</span>)}
          {r.rest.length > 0 && <span className="pill" title="Kartların başlığında axtarılacaq">“{r.rest.join(' ')}”</span>}
        </div>
      )}
    </div>
  );
}

/** Hero search: free text ("Model Y 2020 Bakı 40 minə qədər") or a pasted turbo.az link. */
function SmartInput({ catalog, onApply }) {
  const [v, setV] = useState('');
  const isLink = /turbo\.az|q\[|q%5B/i.test(v);
  const preview = !isLink && v.trim().length > 1 ? parseQuery(v, catalog) : null;
  const go = () => {
    let q;
    if (isLink) q = parseTurboURL(v);
    else if (preview?.params.length) q = new URLSearchParams(preview.params);
    if (q && [...q.keys()].length) { setV(''); onApply(q); }
  };
  return (
    <label className="hsearch-q">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
      <input placeholder="Marka, model və ya açar söz… (məs. Model Y 2020)" value={v} onChange={(e) => setV(e.target.value)}
        onPaste={(e) => { const t = e.clipboardData.getData('text'); if (/turbo\.az|q\[|q%5B/i.test(t)) { const q = parseTurboURL(t); if ([...q.keys()].length) { e.preventDefault(); onApply(q); } } }}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } }} aria-label="Axtarış" />
      {v && <button type="button" className="x" onClick={() => setV('')} aria-label="Təmizlə">×</button>}
      {preview && (
        <div className="smart-preview" onMouseDown={(e) => { e.preventDefault(); go(); }}>
          {preview.used.length ? <>Axtar: {preview.used.map((u) => <b key={u}>{u}</b>)} <span>↵</span></> : <span className="muted">Marka və ya model tanınmadı</span>}
        </div>
      )}
    </label>
  );
}

