import { useEffect, useState } from 'react';
import './telegram.css';

let cfgPromise;
const getConfig = () => (cfgPromise ||= fetch('/api/alerts/config').then((r) => (r.ok ? r.json() : { enabled: false })).catch(() => ({ enabled: false })));

// Renders nothing unless the backend has a Telegram bot configured.
export default function TelegramButton({ body, label }) {
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { getConfig().then((c) => setEnabled(!!c.enabled)); }, []);
  if (!enabled) return null;

  const go = async () => {
    setBusy(true); setErr('');
    const win = window.open('about:blank', '_blank'); // open synchronously to avoid popup blockers
    try {
      const res = await fetch('/api/alerts/subscriptions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.link) throw new Error(data.error || 'Xəta');
      if (win) win.location.href = data.link; else window.location.href = data.link;
    } catch (e) {
      win?.close();
      setErr(e.message);
    } finally { setBusy(false); }
  };
  return (
    <span className="tg-wrap">
      <button type="button" className="tg-btn" onClick={go} disabled={busy}>{busy ? '…' : label}</button>
      {err && <span className="tg-err">{err}</span>}
    </span>
  );
}
