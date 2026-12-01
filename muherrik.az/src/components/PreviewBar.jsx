import { useState } from 'react';
import { adminFetch, isPreview, stopPreview } from '../designPreview.js';

// Sticky bar shown only in the admin's design-preview tab.
export default function PreviewBar() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  if (!isPreview()) return null;
  const leave = (to) => { stopPreview(); window.location.assign(to); };
  async function publish() {
    if (!window.confirm('Qaralama dizayn canlı sayta tətbiq olunsun? Bütün ziyarətçilər yeni görünüşü görəcək.')) return;
    setBusy(true); setMsg('');
    try {
      const r = await adminFetch('/design/publish', { method: 'POST', body: '{}' });
      setMsg(`✓ v${r.version} dərc olundu`);
      setTimeout(() => leave(window.location.pathname + window.location.search), 900);
    } catch (e) { setMsg(e.message); setBusy(false); }
  }
  return (
    <div className="pvbar" role="region" aria-label="Dizayn önizləməsi">
      <span className="pvbar-dot" aria-hidden="true" />
      <b>Dizayn önizləməsi</b>
      <span className="pvbar-txt">Qaralama — bu görünüş yalnız sizə görünür, statistika sayılmır.</span>
      {msg && <span className="pvbar-msg">{msg}</span>}
      <span className="pvbar-act">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={publish}>✓ Təsdiqlə və dərc et</button>
        <button type="button" className="btn btn-ghost" onClick={() => leave('/admin?bolme=dizayn')}>✎ Redaktora qayıt</button>
        <button type="button" className="btn btn-ghost" onClick={() => leave(window.location.pathname + window.location.search)}>✕ Çıx</button>
      </span>
    </div>
  );
}
