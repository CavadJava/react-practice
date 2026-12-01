import { fmtDateAz, fmtDayShort, fmtNum } from '../format.js';
import './priceAnalytics.css';

// Price history & analysis for a listing — answers the buyer's real questions at a glance:
// what does it cost now, how has the price moved, how does it compare with the market, how long has it been listed.
// A currency switch (25 000 ₼ → 25 000 $) is explained as such, with what it means in manat.
const CUR = { AZN: '₼', USD: '$', EUR: '€' };
const pct = (a, b) => (b ? ((a - b) / b) * 100 : 0);
const pctTxt = (p) => `${p > 0 ? '+' : '−'}${Math.abs(p).toFixed(Math.abs(p) < 10 ? 1 : 0).replace('.', ',')}%`;
const orig = (p) => (p.price != null && p.currency ? `${fmtNum(p.price)} ${CUR[p.currency] || p.currency}` : `${fmtNum(p.price_azn)} ₼`);
const foreign = (p) => p.currency && p.currency !== 'AZN';
const curOf = (p) => p.currency || 'AZN';
const daysSince = (d) => Math.max(0, Math.floor((Date.now() - new Date(d)) / 864e5));
// currency names with Azerbaijani case endings: "manatdan dollara"
const FROM = { AZN: 'manatdan', USD: 'dollardan', EUR: 'avrodan' };
const TO = { AZN: 'manata', USD: 'dollara', EUR: 'avroya' };

function classify(points) {
  return points.map((p, i) => {
    if (i === 0) return { p, kind: 'first' };
    const prev = points[i - 1];
    const d = p.price_azn - prev.price_azn;
    return { p, prev, d, pct: pct(p.price_azn, prev.price_azn), kind: curOf(prev) !== curOf(p) ? 'currency' : d < 0 ? 'down' : 'up' };
  });
}

function insight(rows, market) {
  const first = rows[0].p, last = rows[rows.length - 1].p;
  const total = pct(last.price_azn, first.price_azn);
  const downs = rows.filter((r) => r.kind === 'down').length;
  const ups = rows.filter((r) => r.kind === 'up').length;
  const cur = rows.filter((r) => r.kind === 'currency');
  const parts = [];
  if (rows.length === 1) parts.push('Qiymət elan yerləşdiriləndən bəri dəyişməyib.');
  else if (cur.length && !downs && !ups) {
    const c = cur[cur.length - 1];
    parts.push(`Satıcı qiyməti ${FROM[curOf(c.prev)]} ${TO[curOf(c.p)]} keçirib${c.prev.price === c.p.price ? ', məbləğ eyni qalıb' : ''} — manatla qiymət ${pctTxt(total)} ${total > 0 ? 'artıb' : 'azalıb'}.`);
  } else if (Math.abs(total) < 0.05) parts.push('Qiymət dəyişsə də, ilk qiymətə qayıdıb.');
  else if (total < 0) parts.push(`Qiymət ilk elandan bəri ${fmtNum(-(last.price_azn - first.price_azn))} ₼ (${pctTxt(total)}) ucuzlaşıb${downs > 1 ? ` — ${downs} dəfə endirim edilib` : ''}.`);
  else parts.push(`Qiymət ilk elandan bəri ${fmtNum(last.price_azn - first.price_azn)} ₼ (${pctTxt(total)}) bahalaşıb.`);
  if (market?.median_azn) {
    const m = pct(last.price_azn, market.median_azn);
    parts.push(Math.abs(m) < 3 ? `Hazırkı qiymət oxşar ${market.n} elanın ortasına yaxındır.`
      : `Hazırkı qiymət oxşar ${market.n} elanın ortasından ${fmtNum(Math.abs(last.price_azn - market.median_azn))} ₼ ${m < 0 ? 'aşağıdır' : 'yuxarıdır'} (${pctTxt(m)}).`);
  }
  return { text: parts.join(' '), total, tone: total < -0.05 ? 'good' : total > 0.05 ? 'warn' : 'neutral' };
}

export default function PriceHistory({ points, listing }) {
  if (!points || points.length === 0) return null;
  const rows = classify(points);
  const last = points[points.length - 1];
  const market = listing?.market;
  const ins = insight(rows, market);
  const mPct = market?.median_azn ? pct(last.price_azn, market.median_azn) : null;
  const days = listing?.created_at ? daysSince(listing.created_at) : null;
  const changes = rows.length - 1;

  return (
    <section className="pa" aria-label="Qiymət tarixçəsi və analizi">
      <header className="pa-head">
        <h3>Qiymət tarixçəsi</h3>
        <span className="pa-upd">Son yeniləmə: {fmtDateAz(last.changed_at)}</span>
      </header>

      <div className="pa-kpis">
        <div className="pa-kpi">
          <span>Hazırkı qiymət</span>
          <b>{orig(last)}</b>
          <small>{foreign(last) ? `≈ ${fmtNum(last.price_azn)} ₼` : 'manatla'}</small>
        </div>
        <div className="pa-kpi">
          <span>Dəyişiklik</span>
          <b className={changes && Math.abs(ins.total) >= 0.05 ? (ins.total < 0 ? 'good' : 'warn') : ''}>{changes ? pctTxt(ins.total) : '—'}</b>
          <small>{changes ? `${changes} dəfə${rows.some((r) => r.kind === 'currency') ? ' · valyuta' : ''}` : 'dəyişməyib'}</small>
        </div>
        <div className="pa-kpi">
          <span>Bazar ortası</span>
          <b className={mPct == null ? '' : mPct <= -3 ? 'good' : mPct >= 3 ? 'warn' : ''}>{mPct == null ? '—' : Math.abs(mPct) < 3 ? '≈ ortada' : pctTxt(mPct)}</b>
          <small>{market?.median_azn ? `${fmtNum(market.median_azn)} ₼ · ${market.n} elan` : 'kifayət qədər oxşar elan yoxdur'}</small>
        </div>
        <div className="pa-kpi">
          <span>Satışda</span>
          <b>{days == null ? '—' : days === 0 ? '1 gündən az' : `${days} gün`}</b>
          <small>{listing?.created_at ? `${fmtDateAz(listing.created_at)}-dən` : ''}</small>
        </div>
      </div>

      <p className={'pa-insight ' + ins.tone}><span aria-hidden="true">💡</span>{ins.text}</p>

      {points.length >= 2 && <Chart points={points} rows={rows} median={market?.median_azn} />}

      <ol className="pa-tl">
        {[...rows].reverse().slice(0, 8).map(({ p, prev, kind, d, pct: pc }, i) => (
          <li key={i} className={'k-' + kind}>
            <span className="pa-dot" aria-hidden="true">{{ first: '', down: '↓', up: '↑', currency: '⇄' }[kind]}</span>
            <div className="pa-ev">
              <div className="pa-ev-top">
                <b>{orig(p)}</b>
                {foreign(p) && <small>≈ {fmtNum(p.price_azn)} ₼</small>}
                {kind === 'down' && <span className="pa-tag good">Endirim {pctTxt(pc)}</span>}
                {kind === 'up' && <span className="pa-tag warn">Artım {pctTxt(pc)}</span>}
                {kind === 'currency' && <span className="pa-tag info">Valyuta {CUR[curOf(prev)]} → {CUR[curOf(p)]}</span>}
                {kind === 'first' && <span className="pa-tag">İlk qiymət</span>}
              </div>
              <span className="pa-ev-sub">
                {kind === 'down' && `${fmtNum(Math.abs(d))} ₼ ucuzlaşıb`}
                {kind === 'up' && `${fmtNum(d)} ₼ bahalaşıb`}
                {kind === 'currency' && (Math.abs(pc) >= 0.05 ? `manat qarşılığı ${pctTxt(pc)} (${fmtNum(prev.price_azn)} → ${fmtNum(p.price_azn)} ₼)` : 'manat qarşılığı dəyişməyib')}
                {kind === 'first' && 'elan yerləşdiriləndə'}
              </span>
            </div>
            <time dateTime={p.changed_at}>{fmtDateAz(p.changed_at, { time: true })}</time>
          </li>
        ))}
      </ol>
      {rows.length > 8 && <div className="pa-more">… və daha {rows.length - 8} köhnə dəyişiklik</div>}
    </section>
  );
}

// compact step chart in manat; the market median as a dashed reference line; currency switches as diamonds
function Chart({ points, rows, median }) {
  const W = 640, H = 130, L = 8, R = 92, T = 14, B = 24;
  const ts = points.map((p) => new Date(p.changed_at).getTime());
  const ps = points.map((p) => p.price_azn);
  const t0 = Math.min(...ts), t1 = Math.max(...ts);
  const vals = median ? [...ps, median] : ps;
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi === lo) { lo *= 0.95; hi *= 1.05; }
  const pad = (hi - lo) * 0.15; lo -= pad; hi += pad;
  const x = (t) => L + (t1 === t0 ? (W - L - R) / 2 : ((t - t0) / (t1 - t0)) * (W - L - R));
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  let d = `M${x(ts[0])},${y(ps[0])}`;
  for (let i = 1; i < ps.length; i++) d += ` H${x(ts[i])} V${y(ps[i])}`;
  const area = `${d} V${H - B} H${x(ts[0])} Z`;
  const lastY = y(ps[ps.length - 1]);
  return (
    <svg className="pa-chart" viewBox={`0 0 ${W} ${H}`} role="img"
      aria-label={`Qiymət ${fmtNum(ps[0])} ₼-dən ${fmtNum(ps[ps.length - 1])} ₼-ə${median ? `, bazar ortası ${fmtNum(median)} ₼` : ''}`}>
      <defs>
        <linearGradient id="paFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2563eb" stopOpacity=".22" /><stop offset="1" stopColor="#2563eb" stopOpacity="0" />
        </linearGradient>
      </defs>
      {median && (
        <g className="pa-med">
          <line x1={L} x2={W - R} y1={y(median)} y2={y(median)} />
          <text x={W - R + 6} y={y(median) + 4}>bazar {fmtNum(median / 1000)}k</text>
        </g>
      )}
      <path d={area} fill="url(#paFill)" />
      <path d={d} className="pa-line" />
      {points.map((p, i) => {
        const k = rows[i].kind;
        const cx = x(ts[i]), cy = y(ps[i]);
        const tip = <title>{`${fmtDateAz(p.changed_at)}: ${orig(p)}${foreign(p) ? ` ≈ ${fmtNum(p.price_azn)} ₼` : ''}`}</title>;
        return k === 'currency'
          ? <rect key={i} x={cx - 5} y={cy - 5} width="10" height="10" transform={`rotate(45 ${cx} ${cy})`} className="pa-pt cur">{tip}</rect>
          : <circle key={i} cx={cx} cy={cy} r={i === points.length - 1 ? 5.5 : 4} className={'pa-pt' + (i === points.length - 1 ? ' now' : '')}>{tip}</circle>;
      })}
      <text x={W - R + 6} y={lastY + 4} className="pa-now">{fmtNum(ps[ps.length - 1] / 1000)}k ₼</text>
      <text x={x(t0)} y={H - 6} className="pa-ax" textAnchor={t1 === t0 ? 'middle' : 'start'}>{fmtDayShort(t0)}</text>
      {t1 !== t0 && <text x={W - R} y={H - 6} className="pa-ax" textAnchor="end">{fmtDayShort(t1)}</text>}
    </svg>
  );
}
