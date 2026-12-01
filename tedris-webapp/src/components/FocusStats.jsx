import { useEffect, useState } from 'react';
import { readToday, readRecent } from '../focusLog.js';
import FocusReport from './FocusReport.jsx';

function fmtMin(sec) {
  const m = Math.round(sec / 60);
  if (m < 60) return `${m} dəq`;
  return `${Math.floor(m / 60)} sa ${m % 60} dəq`;
}

// Profil zolağında bu günün fokus məlumatı
export default function FocusStats() {
  const [today, setToday] = useState(readToday);
  const [week, setWeek] = useState(() => readRecent(7));
  const [showWeek, setShowWeek] = useState(false);
  const [showReport, setShowReport] = useState(false);

  useEffect(() => {
    const update = () => {
      setToday(readToday());
      setWeek(readRecent(7));
    };
    window.addEventListener('focus-log', update);
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener('focus-log', update);
      window.removeEventListener('storage', update);
    };
  }, []);

  const max = Math.max(1, ...week.map((d) => d.focusSec));

  return (
    <span className="focus-stats">
      <span>Bu gün: <strong>{fmtMin(today.focusSec)}</strong> fokus · {today.pomodoros} dövrə</span>
      <button type="button" className="focus-stats-toggle" onClick={() => setShowWeek((v) => !v)} aria-expanded={showWeek}>
        {showWeek ? 'Gizlət' : 'Həftə'}
      </button>
      <button type="button" className="focus-stats-toggle" onClick={() => setShowReport((v) => !v)} aria-expanded={showReport}>
        {showReport ? 'Hesabatı bağla' : 'Hesabat'}
      </button>
      {showReport && <FocusReport />}
      {showWeek && (
        <span className="focus-week" aria-label="Son 7 gün">
          {week.map((d) => (
            <span key={d.day} className="focus-week-col" title={`${d.day}: ${fmtMin(d.focusSec)}, ${d.pomodoros} dövrə`}>
              <i style={{ height: `${Math.round((d.focusSec / max) * 100)}%` }} />
              <small>{d.day.slice(8)}</small>
            </span>
          ))}
        </span>
      )}
    </span>
  );
}
