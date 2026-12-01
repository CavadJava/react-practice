import { useState, useRef } from 'react';

const SYNC_UI = {
  loading: ['⏳', 'DB-yə qoşulur...'],
  saving: ['💾', 'Yadda saxlanılır...'],
  synced: ['🟢', 'DB ilə sinxron'],
  offline: ['🟠', 'Offline — lokal saxlanılır'],
  error: ['🔴', 'DB xətası'],
};

function SyncStatus({ sync }) {
  if (!sync) return null;
  const [icon, label] = SYNC_UI[sync.status] || SYNC_UI.loading;
  const at = sync.savedAt ? new Date(sync.savedAt).toLocaleTimeString('az-AZ', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';
  return (
    <div className={`sync ${sync.status}`} title={sync.error || (at ? `Son yazılma: ${at} · v${sync.version}` : '')}>
      <span>{icon} {label}</span>
      {at && sync.status === 'synced' && <small>{at} · v{sync.version}</small>}
      {(sync.status === 'offline' || sync.status === 'error') && (
        <button className="btn sm" onClick={sync.retry}>Yenidən</button>
      )}
    </div>
  );
}

export default function Sidebar({ state, fullState, sync, urgent = 0, focusId, dispatch, activeId, onSelect }) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [key, setKey] = useState('');
  const fileRef = useRef();

  const submit = (e) => {
    e.preventDefault();
    if (!name.trim() || !key.trim()) return;
    dispatch({ type: 'project/add', name: name.trim(), key: key.trim() });
    setName('');
    setKey('');
    setAdding(false);
  };

  const exportData = () => {
    const blob = new Blob([JSON.stringify(fullState, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `jira-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };

  const importData = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (confirm('Mövcud məlumatlar əvəz olunacaq. Davam?')) dispatch({ type: 'import', data });
    } catch {
      alert('Fayl oxunmadı');
    }
    e.target.value = '';
  };

  return (
    <aside className="sidebar">
      <div className="brand" onClick={() => onSelect(null)}><span className="logo">MJ</span><span>My Jira<small>Admin panel</small></span></div>
      <div className="ws">
        <select
          value={fullState.activeWorkspaceId}
          onChange={(e) => { dispatch({ type: 'workspace/select', id: e.target.value }); onSelect(null); }}
        >
          {fullState.workspaces.map((w) => <option key={w.id} value={w.id}>🏢 {w.name}</option>)}
        </select>
        <div className="ws-actions">
          <button title="Yeni iş yeri" onClick={() => {
            const n = prompt('Yeni iş yerinin adı:');
            if (n?.trim()) { dispatch({ type: 'workspace/add', name: n.trim() }); onSelect(null); }
          }}>＋</button>
          <button title="Adını dəyiş" onClick={() => {
            const cur = fullState.workspaces.find((w) => w.id === fullState.activeWorkspaceId);
            const n = prompt('Yeni ad:', cur.name);
            if (n?.trim()) dispatch({ type: 'workspace/rename', id: cur.id, name: n.trim() });
          }}>✎</button>
          <button title="Sil" disabled={fullState.workspaces.length <= 1} onClick={() => {
            if (confirm('Bu iş yeri və bütün layihələri silinsin?')) {
              dispatch({ type: 'workspace/delete', id: fullState.activeWorkspaceId });
              onSelect(null);
            }
          }}>🗑</button>
        </div>
      </div>
      <button className={`nav ${!activeId ? 'active' : ''}`} onClick={() => onSelect(null)}>
        📊 Dashboard
        {urgent > 0 && <span className="badge alert-badge" title="Gecikmiş / bu gün bitməli">🔔 {urgent}</span>}
      </button>
      <div className="side-title">Layihələr</div>
      {[...state.projects].sort((a, b) => (b.id === focusId) - (a.id === focusId)).map((p) => {
        const count = state.tasks.filter((t) => t.projectId === p.id && t.status !== 'done').length;
        const isFocus = p.id === focusId;
        return (
          <button key={p.id} className={`nav ${activeId === p.id ? 'active' : ''} ${isFocus ? 'focused' : ''}`} onClick={() => onSelect(p.id)}>
            <span
              className={`focus-star ${isFocus ? 'on' : ''}`}
              title={isFocus ? 'Fokusu götür' : 'Fokus layihə et'}
              onClick={(e) => { e.stopPropagation(); dispatch({ type: 'workspace/focus', projectId: isFocus ? null : p.id }); }}
            >🎯</span>
            <span className="pkey">{p.key}</span> {p.name}
            {count > 0 && <span className="badge">{count}</span>}
          </button>
        );
      })}
      {adding ? (
        <form className="side-form" onSubmit={submit}>
          <input autoFocus placeholder="Layihə adı" value={name} onChange={(e) => setName(e.target.value)} />
          <input placeholder="Açar (məs. API)" maxLength={6} value={key} onChange={(e) => setKey(e.target.value)} />
          <div className="row">
            <button className="btn primary">Yarat</button>
            <button type="button" className="btn" onClick={() => setAdding(false)}>Ləğv</button>
          </div>
        </form>
      ) : (
        <button className="nav add" onClick={() => setAdding(true)}>+ Yeni layihə</button>
      )}
      <SyncStatus sync={sync} />
      <div className="side-foot">
        <button className="btn sm" onClick={exportData}>⬇ Export</button>
        <button className="btn sm" onClick={() => fileRef.current.click()}>⬆ Import</button>
        <input ref={fileRef} type="file" accept="application/json" hidden onChange={importData} />
      </div>
    </aside>
  );
}
