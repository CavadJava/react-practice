import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import './landing.css';
import './calc.css';

const DEFAULTS = { km: 15000, years: 8, elec: 0.10, petrol: 1.10, evCons: 17, iceCons: 9, evPrice: '', icePrice: '', evServ: 150, iceServ: 450 };

const PRESETS = [
  { id: 'city', label: '🏙 Şəhər', hint: '10 000 km/il', v: { km: 10000, evCons: 15, iceCons: 10 } },
  { id: 'mixed', label: '🛣 Qarışıq', hint: '15 000 km/il', v: { km: 15000, evCons: 17, iceCons: 9 } },
  { id: 'taxi', label: '🚕 Taksi', hint: '50 000 km/il', v: { km: 50000, evCons: 16, iceCons: 8.5 } },
  { id: 'suv', label: '🚙 Krossover', hint: 'Model Y vs RAV4', v: { km: 15000, evCons: 18, iceCons: 10.5, evPrice: 75000, icePrice: 62000 } },
];

const fmt = (n) => Math.round(n).toLocaleString('az-AZ').replace(/,/g, ' ') + ' ₼';
const kfmt = (n) => (n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : String(Math.round(n)));

function Field({ id, label, unit, value, onChange, min, max, step, slider = true, placeholder }) {
  return (
    <div className="kc-field">
      <label htmlFor={`kc-${id}`}>{label}{placeholder && <em> · istəyə görə</em>}</label>
      <div className="kc-inp">
        <input id={`kc-${id}`} type="number" inputMode="decimal" min={min} max={max} step={step} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
        <span>{unit}</span>
      </div>
      {slider && (
        <input className="kc-range" type="range" aria-hidden="true" tabIndex={-1} min={min} max={max} step={step}
          value={value === '' ? min : value} onChange={(e) => onChange(e.target.value)} />
      )}
    </div>
  );
}

export default function CostCalculator() {
  const [v, setV] = useState(DEFAULTS);
  const [preset, setPreset] = useState('mixed');
  const [hover, setHover] = useState(null);
  const set = (k) => (val) => { setPreset(null); setV((p) => ({ ...p, [k]: val })); };
  const n = (k) => Math.max(0, parseFloat(v[k]) || 0);

  useEffect(() => {
    const prev = document.title;
    document.title = 'Elektro vs benzin xərc kalkulyatoru — Masinbaz.az';
    return () => { document.title = prev; };
  }, []);

  const r = useMemo(() => {
    const years = Math.min(20, Math.max(1, Math.round(n('years'))));
    const evEnergy = (n('km') / 100) * n('evCons') * n('elec');
    const iceEnergy = (n('km') / 100) * n('iceCons') * n('petrol');
    const evYear = evEnergy + n('evServ'), iceYear = iceEnergy + n('iceServ');
    const ev = [n('evPrice')], ice = [n('icePrice')];
    for (let y = 1; y <= years; y++) { ev.push(ev[y - 1] + evYear); ice.push(ice[y - 1] + iceYear); }
    let be = null;
    if (ev[0] <= ice[0]) be = 0;
    else if (evYear < iceYear) be = (ev[0] - ice[0]) / (iceYear - evYear);
    const co2 = (n('km') / 100) * n('iceCons') * 2.31 * years / 1000; // t, benzin 2.31 kq/L
    return { years, evEnergy, iceEnergy, evYear, iceYear, ev, ice, be, co2, diff: ice[years] - ev[years] };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v]);

  const applyPreset = (p) => { setPreset(p.id); setV({ ...DEFAULTS, ...p.v }); };

  // chart
  const W = 720, H = 300, PL = 52, PR = 16, PT = 16, PB = 34;
  const maxV = Math.max(...r.ev, ...r.ice, 1) * 1.08;
  const X = (i) => PL + (i / r.years) * (W - PL - PR);
  const Y = (val) => PT + (1 - val / maxV) * (H - PT - PB);
  const line = (a) => a.map((val, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(val).toFixed(1)}`).join(' ');
  const area = (a) => `${line(a)} L${X(r.years)},${Y(0)} L${X(0)},${Y(0)} Z`;
  const ticks = [0, .25, .5, .75, 1].map((t) => t * maxV);
  const onMove = (e) => {
    const b = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - b.left) / b.width) * W;
    setHover(Math.min(r.years, Math.max(0, Math.round(((px - PL) / (W - PL - PR)) * r.years))));
  };

  const evWins = r.diff >= 0;
  const beText = r.be === null ? 'Bu şərtlərlə yoxdur'
    : r.be === 0 ? 'Dərhal'
    : r.be <= r.years ? `${r.be.toFixed(1)} il` : `~${r.be.toFixed(1)} il`;

  return (
    <div className="kc">
      <header className="kc-hero">
        <span className="lp-eyebrow">Xərc kalkulyatoru</span>
        <h1>Elektro, yoxsa <span>benzin?</span></h1>
        <p>Yürüşünüzü və qiymətləri daxil edin — illər üzrə ümumi sahiblik xərcini, qənaəti və özünü doğrultma müddətini görün.</p>
      </header>

      <div className="kc-presets" role="group" aria-label="Hazır ssenarilər">
        {PRESETS.map((p) => (
          <button key={p.id} type="button" className={'kc-chip' + (preset === p.id ? ' on' : '')} onClick={() => applyPreset(p)}>
            <b>{p.label}</b><small>{p.hint}</small>
          </button>
        ))}
      </div>

      <div className="kc-grid">
        <aside className="kc-form">
          <section className="kc-card">
            <h2>🧭 İstifadə</h2>
            <Field id="km" label="İllik yürüş" unit="km" value={v.km} onChange={set('km')} min={2000} max={80000} step={1000} />
            <Field id="years" label="Sahiblik müddəti" unit="il" value={v.years} onChange={set('years')} min={1} max={20} step={1} />
          </section>
          <section className="kc-card kc-ev">
            <h2><i />Elektromobil</h2>
            <Field id="evCons" label="Sərfiyyat" unit="kWh/100" value={v.evCons} onChange={set('evCons')} min={10} max={30} step={0.5} />
            <Field id="elec" label="Elektrik qiyməti" unit="₼/kWh" value={v.elec} onChange={set('elec')} min={0.05} max={0.6} step={0.01} />
            <Field id="evServ" label="Servis + sığorta" unit="₼/il" value={v.evServ} onChange={set('evServ')} min={0} max={3000} step={50} />
            <Field id="evPrice" label="Alış qiyməti" unit="₼" value={v.evPrice} onChange={set('evPrice')} min={0} max={200000} step={1000} slider={false} placeholder="—" />
          </section>
          <section className="kc-card kc-ice">
            <h2><i />Benzinli</h2>
            <Field id="iceCons" label="Sərfiyyat" unit="L/100" value={v.iceCons} onChange={set('iceCons')} min={4} max={20} step={0.5} />
            <Field id="petrol" label="Benzin qiyməti" unit="₼/L" value={v.petrol} onChange={set('petrol')} min={0.8} max={2.5} step={0.05} />
            <Field id="iceServ" label="Servis + sığorta" unit="₼/il" value={v.iceServ} onChange={set('iceServ')} min={0} max={3000} step={50} />
            <Field id="icePrice" label="Alış qiyməti" unit="₼" value={v.icePrice} onChange={set('icePrice')} min={0} max={200000} step={1000} slider={false} placeholder="—" />
          </section>
          <button type="button" className="kc-reset" onClick={() => { setPreset('mixed'); setV(DEFAULTS); }}>↺ Standart dəyərlər</button>
        </aside>

        <main className="kc-out">
          <section className={'kc-hl ' + (evWins ? 'ev' : 'ice')}>
            <span>{r.years} ildə {evWins ? 'elektromobil' : 'benzinli'} daha sərfəlidir</span>
            <strong>{fmt(Math.abs(r.diff))}</strong>
            <small>qənaət · ayda ~{fmt(Math.abs(r.diff) / (r.years * 12))}</small>
          </section>

          <div className="kc-kpis">
            <div className="kc-kpi ev"><span>Elektro · cəmi</span><b>{fmt(r.ev[r.years])}</b><small>{fmt(r.evEnergy / 12)}/ay enerji</small></div>
            <div className="kc-kpi ice"><span>Benzin · cəmi</span><b>{fmt(r.ice[r.years])}</b><small>{fmt(r.iceEnergy / 12)}/ay yanacaq</small></div>
            <div className="kc-kpi"><span>Özünü doğrultma</span><b>{beText}</b><small>{r.be !== null && r.be > r.years ? 'seçilən müddətdən sonra' : 'alış fərqi qənaətlə bağlanır'}</small></div>
            <div className="kc-kpi"><span>CO₂ azalması</span><b>{r.co2.toFixed(1)} t</b><small>egzoz tullantısı, {r.years} il</small></div>
          </div>

          <section className="kc-card kc-chartc">
            <div className="kc-chead">
              <h2>Kumulyativ xərc</h2>
              <div className="kc-legend"><span className="ev">Elektro</span><span className="ice">Benzin</span></div>
            </div>
            <div className="kc-chartw">
              <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="İllər üzrə kumulyativ xərc qrafiki"
                onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
                <defs>
                  <linearGradient id="kcg-ev" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--kc-ev)" stopOpacity=".22" /><stop offset="1" stopColor="var(--kc-ev)" stopOpacity="0" /></linearGradient>
                  <linearGradient id="kcg-ice" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--kc-ice)" stopOpacity=".18" /><stop offset="1" stopColor="var(--kc-ice)" stopOpacity="0" /></linearGradient>
                </defs>
                {ticks.map((t, i) => (
                  <g key={i}>
                    <line x1={PL} x2={W - PR} y1={Y(t)} y2={Y(t)} className="kc-grid-l" />
                    <text x={PL - 8} y={Y(t) + 4} textAnchor="end" className="kc-ax">{kfmt(t)}</text>
                  </g>
                ))}
                {Array.from({ length: r.years + 1 }, (_, i) => (r.years <= 12 || i % 2 === 0) && (
                  <text key={i} x={X(i)} y={H - 10} textAnchor="middle" className="kc-ax">{i}</text>
                ))}
                <path d={area(r.ice)} fill="url(#kcg-ice)" />
                <path d={area(r.ev)} fill="url(#kcg-ev)" />
                <path d={line(r.ice)} className="kc-l ice" />
                <path d={line(r.ev)} className="kc-l ev" />
                {r.be !== null && r.be > 0 && r.be <= r.years && (
                  <g>
                    <line x1={X(r.be)} x2={X(r.be)} y1={PT} y2={Y(0)} className="kc-be" />
                    <text x={X(r.be) + 6} y={PT + 12} className="kc-ax kc-be-t">özünü doğrultma</text>
                  </g>
                )}
                {hover !== null && (
                  <g>
                    <line x1={X(hover)} x2={X(hover)} y1={PT} y2={Y(0)} className="kc-cross" />
                    <circle cx={X(hover)} cy={Y(r.ice[hover])} r="5" className="kc-dot ice" />
                    <circle cx={X(hover)} cy={Y(r.ev[hover])} r="5" className="kc-dot ev" />
                  </g>
                )}
              </svg>
              {hover !== null && (
                <div className="kc-tip" style={{ left: `${(X(hover) / W) * 100}%` }}>
                  <b>{hover}-ci il</b>
                  <span className="ev">Elektro {fmt(r.ev[hover])}</span>
                  <span className="ice">Benzin {fmt(r.ice[hover])}</span>
                </div>
              )}
            </div>
          </section>

          <section className="kc-card">
            <h2>İllər üzrə</h2>
            <div className="kc-tbl">
              <table>
                <thead><tr><th>İl</th><th>Elektro</th><th>Benzin</th><th>Fərq</th></tr></thead>
                <tbody>
                  {r.ev.map((e, i) => i > 0 && (
                    <tr key={i}>
                      <td>{i}</td><td>{fmt(e)}</td><td>{fmt(r.ice[i])}</td>
                      <td className={r.ice[i] - e >= 0 ? 'pos' : 'neg'}>{r.ice[i] - e >= 0 ? '+' : '−'}{fmt(Math.abs(r.ice[i] - e))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="kc-note">
            <b>ℹ️ Fərziyyələr.</b> Standart dəyərlər ev şarjı, AI-92 qiyməti və orta sərfiyyat əsasındadır — öz rəqəmlərinizlə dəyişin.
            Vergi, gömrük, amortizasiya və batareya dəyişməsi daxil deyil. CO₂ yalnız benzinin yanmasından (2.31 kq/L) hesablanır.
            <div className="kc-cta">
              <Link to="/elanlar?fuel=electric" className="btn btn-primary">⚡ Elektromobil elanları</Link>
              <Link to="/kredit" className="btn">💳 Kredit kalkulyatoru</Link>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
