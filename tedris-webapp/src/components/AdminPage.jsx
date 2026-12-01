import { useEffect, useMemo, useState } from 'react';
import { identityApi, isAdmin, INTERVIEW } from '../auth.js';
import { sections } from '../data/content.js';

// Admin screen: pick a subscriber, tick the lessons (files or whole folders)
// they may read, save. Grants are stored in identity; this page only edits them.
export default function AdminPage() {
  if (!isAdmin()) {
    return <div className="doc-main"><p className="notice">Bu səhifə yalnız adminlər üçündür.</p></div>;
  }
  return <Grants />;
}

function Grants() {
  const [customers, setCustomers] = useState([]);
  const [userId, setUserId] = useState('');
  const [granted, setGranted] = useState(() => new Set());
  const [draft, setDraft] = useState(() => new Set());
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    identityApi(`${INTERVIEW}/customers`)
      .then((list) => setCustomers(list || []))
      .catch((err) => setStatus({ kind: 'error', text: err.message }));
  }, []);

  useEffect(() => {
    if (!userId) return;
    identityApi(`${INTERVIEW}/grants?user_id=${encodeURIComponent(userId)}`)
      .then((d) => {
        const s = new Set(d.paths || []);
        setGranted(s);
        setDraft(new Set(s));
      })
      .catch((err) => setStatus({ kind: 'error', text: err.message }));
  }, [userId]);

  const toggle = (path) =>
    setDraft((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });

  async function save() {
    setBusy(true);
    setStatus(null);
    try {
      const add = [...draft].filter((p) => !granted.has(p));
      const remove = [...granted].filter((p) => !draft.has(p));
      if (add.length) {
        await identityApi(`${INTERVIEW}/grants`, {
          method: 'POST',
          body: JSON.stringify({ user_id: userId, paths: add }),
        });
      }
      for (const path of remove) {
        await identityApi(`${INTERVIEW}/grants/revoke`, {
          method: 'POST',
          body: JSON.stringify({ user_id: userId, path }),
        });
      }
      setGranted(new Set(draft));
      setStatus({ kind: 'ok', text: 'Yadda saxlanıldı' });
    } catch (err) {
      setStatus({ kind: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="doc-main admin-page">
      <h1>İcazələr</h1>
      <p className="home-lead">Hər istifadəçi üçün hansı dərslərin açıq olacağını seçin. Qovluq seçilsə, içindəki bütün dərslər açılır.</p>

      <label htmlFor="admin-user">İstifadəçi</label>
      <select id="admin-user" value={userId} onChange={(e) => setUserId(e.target.value)}>
        <option value="">— seçin —</option>
        {customers.map((c) => (
          <option key={c.user_id} value={c.user_id}>
            {c.name} ({c.username}) {c.subscripted ? '' : '— abunə yoxdur'}
          </option>
        ))}
      </select>

      {userId && (
        <>
          <div className="admin-tree">
            {sections.map((s) => (
              <TickTree key={s.path} node={s} draft={draft} toggle={toggle} depth={0} />
            ))}
          </div>
          <div className="admin-actions">
            <button type="button" className="auth-submit" onClick={save} disabled={busy}>
              {busy ? 'Saxlanılır…' : 'Saxla'}
            </button>
            {status && <span className={status.kind === 'error' ? 'auth-error' : 'notice'}>{status.text}</span>}
          </div>
        </>
      )}
    </div>
  );
}

function TickTree({ node, draft, toggle, depth }) {
  const [open, setOpen] = useState(depth < 1);
  const checked = draft.has(node.path);
  const isFolder = node.type === 'folder';
  const label = useMemo(() => node.title || node.name, [node]);
  // Virtual sidebar groups (path contains "/__") are not real content paths.
  const virtual = node.path.includes('/__');
  return (
    <div style={{ paddingLeft: depth * 16 }} className="admin-row">
      <label>
        {!virtual && <input type="checkbox" checked={checked} onChange={() => toggle(node.path)} />}
        {isFolder ? (
          <button type="button" className="admin-fold" onClick={() => setOpen((v) => !v)}>
            {label} {open ? '▾' : '▸'}
          </button>
        ) : (
          <span>{label}</span>
        )}
      </label>
      {isFolder && open &&
        node.children.map((c) => (
          <TickTree key={c.path} node={c} draft={draft} toggle={toggle} depth={depth + 1} />
        ))}
    </div>
  );
}
