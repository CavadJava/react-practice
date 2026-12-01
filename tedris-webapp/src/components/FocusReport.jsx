import { useEffect, useState } from 'react';
import { readToday, readWeek, readMonth } from '../focusLog.js';

const MONTHS = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'İyun', 'İyul', 'Avqust', 'Sentyabr', 'Oktyabr', 'Noyabr', 'Dekabr'];

function fmt(sec) {
  const m = Math.round(sec / 60);
  if (m < 60) return `${m} dəq`;
  return `${Math.floor(m / 60)} sa ${m % 60} dəq`;
}

function Summary({ r }) {
  return (
    <div className="rep-sum">
      <div><span>Ümumi fokus</span><strong>{fmt(r.totalSec)}</strong></div>
      <div><span>Dövrə</span><strong>{r.totalPomo}</strong></div>
      <div><span>Aktiv gün</span><strong>{r.activeDays}</strong></div>
      <div><span>Aktiv gün ort.</span><strong>{fmt(r.avgSec)}</strong></div>
      <div>
        <span>Ən yaxşı gün</span>
        <strong>{r.best ? `${r.best.day.slice(8)} · ${fmt(r.best.focusSec)}` : '—'}</strong>
      </div>
    </div>
  );
}

function Bars({ days, labelOf }) {
  const max = Math.max(1, ...days.map((d) => d.focusSec));
  return (
    <div className="rep-bars" role="img" aria-label="Günlük fokus diaqramı">
      {days.map((d) => (
        <span key={d.day} className="rep-col" title={`${d.day}: ${fmt(d.focusSec)}, ${d.pomodoros} dövrə`}>
          <i style={{ height: `${Math.round((d.focusSec / max) * 100)}%` }} />
          <small>{labelOf(d)}</small>
        </span>
      ))}
    </div>
  );
}

// Gündəlik / həftəlik / aylıq hesabat paneli (profil zolağında açılır)
export default function FocusReport() {
  const now = new Date();
  const [tab, setTab] = useState('day');
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth());
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const bump = () => setTick((t) => t + 1);
    window.addEventListener('focus-log', bump);
    window.addEventListener('storage', bump);
    return () => {
      window.removeEventListener('focus-log', bump);
      window.removeEventListener('storage', bump);
    };
  }, []);

  const today = readToday();
  const week = readWeek();
  const monthly = readMonth(year, month);

  function shiftMonth(delta) {
    const d = new Date(year, month + delta, 1);
    setYear(d.getFullYear());
    setMonth(d.getMonth());
  }

  const isCurrentMonth = year === now.getFullYear() && month === now.getMonth();

  return (
    <div className="rep" data-tick={tick}>
      <div className="rep-tabs" role="tablist">
        {[
          ['day', 'Gündəlik'],
          ['week', 'Həftəlik'],
          ['month', 'Aylıq'],
        ].map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            className={tab === k ? 'is-active' : ''}
            onClick={() => setTab(k)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'day' && (
        <div className="rep-day">
          <div className="rep-big">{fmt(today.focusSec)}</div>
          <p>{today.pomodoros} tamamlanmış dövrə · bugünkü tarix {now.toLocaleDateString('az-AZ')}</p>
          <p className="rep-hint">Hədəf: 2 saat fokus (120 dəq). Bu gün: {Math.min(100, Math.round((today.focusSec / 7200) * 100))}%</p>
        </div>
      )}

      {tab === 'week' && (
        <>
          <Summary r={week} />
          <Bars days={week.days} labelOf={(d) => d.day.slice(8)} />
        </>
      )}

      {tab === 'month' && (
        <>
          <div className="rep-nav">
            <button type="button" onClick={() => shiftMonth(-1)} aria-label="Əvvəlki ay">‹</button>
            <strong>{MONTHS[month]} {year}</strong>
            <button type="button" onClick={() => shiftMonth(1)} disabled={isCurrentMonth} aria-label="Növbəti ay">›</button>
          </div>
          <Summary r={monthly} />
          <Bars days={monthly.days} labelOf={(d) => String(d.dom)} />
        </>
      )}
    </div>
  );
}
