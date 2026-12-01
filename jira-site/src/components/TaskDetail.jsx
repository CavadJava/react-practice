import { useState } from 'react';
import { STATUSES, STATUS_LABEL, PRIORITIES, PRIORITY_LABEL, PRIORITY_RANK, SUB_STATUSES, subStatusOf, ENVS, ENV_LABEL, totalHours, fmt, fmtDate, today } from '../store.js';

// ISO → "YYYY-MM-DDTHH:MM" in local time for <input type="datetime-local">
function toLocalInput(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

// a micro task opened as its own task (drawer), always linked to its parent
export function SubDetail({ state, task, subId, dispatch, onClose, onOpenParent }) {
  const sub = task.subtasks.find((x) => x.id === subId);
  const [title, setTitle] = useState(sub?.title || '');
  if (!sub) return null;
  const st = subStatusOf(sub);
  const frozen = task.status === 'paused';
  const idx = task.subtasks.findIndex((x) => x.id === sub.id) + 1;
  const upd = (patch) => dispatch({ type: 'sub/update', taskId: task.id, id: sub.id, patch });
  const history = state.activity.filter((a) => a.taskId === task.id && a.text.includes(`"${sub.title}"`) || (a.taskId === task.id && a.text.endsWith(`— ${sub.title}`)));
  const project = state.projects.find((p) => p.id === task.projectId);
  const saveTitle = () => {
    const v = title.trim();
    if (v && v !== sub.title) {
      upd({ title: v });
    } else setTitle(sub.title);
  };
  const remove = () => {
    if (confirm(`Mikro task "${sub.title}" silinsin?`)) {
      dispatch({ type: 'sub/delete', taskId: task.id, id: sub.id });
      onOpenParent();
    }
  };
  const siblings = task.subtasks;
  return (
    <div className="overlay" onClick={onClose}>
      <div className="drawer sub-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-head">
          <span className="code">☑ {task.code}.{idx} <span className="tag-micro">mikro task</span></span>
          <div className="row">
            <button className="btn danger sm" onClick={remove}>Sil</button>
            <button className="btn sm" onClick={onClose}>✕</button>
          </div>
        </div>

        <button className="parent-link" onClick={onOpenParent} title="Əsas taskı aç">
          ↳ Əsas task: <b>{task.code}</b> {task.title}
          <span className={`status ${task.status}`}>{STATUS_LABEL[task.status]}</span>
          <span className="muted">· {project?.name}</span>
        </button>

        {frozen && (
          <div className="pause-box paused">
            <div><b>⏸ Əsas task pauzadadır</b> — bu mikro taskın statusu dəyişdirilə bilməz.</div>
          </div>
        )}

        <input className="title-input" value={title} onChange={(e) => setTitle(e.target.value)} onBlur={saveTitle}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />

        <div className="fields">
          <label>Status
            <select value={st} disabled={frozen} onChange={(e) => dispatch({ type: 'sub/move', taskId: task.id, id: sub.id, status: e.target.value })}>
              {SUB_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
            </select>
          </label>
          <label>Prioritet
            <select value={sub.priority || 'medium'} onChange={(e) => upd({ priority: e.target.value })}>
              {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
            </select>
          </label>
          <label>Deadline
            <input type="date" value={sub.dueDate || ''} onChange={(e) => upd({ dueDate: e.target.value })} />
          </label>
          <label>Yaradılıb
            <div className="stat sm">{fmt(sub.createdAt)}</div>
          </label>
          <label>Bitib
            <div className="stat sm">{sub.doneAt ? fmt(sub.doneAt) : '—'}</div>
          </label>
          <label>Əsas taskın deadline-ı
            <div className="stat sm">{fmtDate(task.dueDate)}</div>
          </label>
        </div>

        <h4 className="sub-h">Əsas taskın digər mikro taskları ({siblings.filter((x) => x.done).length}/{siblings.length})</h4>
        <ul className="subs">
          {siblings.map((x) => (
            <li key={x.id} className={`${x.done ? 'done' : ''} ${x.id === sub.id ? 'current' : ''}`}>
              <span className={`prio ${x.priority || 'medium'}`}>{PRIORITY_LABEL[x.priority || 'medium']}</span>
              <span className="grow">{x.title}{x.id === sub.id && <small className="muted"> (bu)</small>}</span>
              <span className={`status ${subStatusOf(x)}`}>{STATUS_LABEL[subStatusOf(x)]}</span>
            </li>
          ))}
        </ul>

        <h4 className="sub-h">Tarixçə ({history.length})</h4>
        <ul className="timeline">
          {history.map((h) => <li key={h.id}><span className="muted">{fmt(h.at)}</span> {h.text}</li>)}
          {!history.length && <li className="muted">Hələ qeyd yoxdur</li>}
        </ul>
      </div>
    </div>
  );
}

function PauseBox({ state, task, dispatch, open, setOpen }) {
  const [byId, setById] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newPrio, setNewPrio] = useState('critical');
  const [reason, setReason] = useState('');
  const by = task.pausedBy && state.tasks.find((t) => t.id === task.pausedBy);
  const waiting = state.tasks.filter((t) => t.pausedBy === task.id);

  if (task.pausedBy) {
    return (
      <div className="pause-box paused">
        <div>
          <b>⏸ Pauzadadır</b> — {by ? <><span className="pkey">{by.code}</span> {by.title} <span className={`prio ${by.priority}`}>{PRIORITY_LABEL[by.priority]}</span> taskına görə</> : 'bloklayan task tapılmadı'}
          <div className="muted">
            {fmt(task.pausedAt)}-dan bəri{task.pauseReason ? ` · Səbəb: ${task.pauseReason}` : ''}
            {by && ` · ${by.code} "${STATUS_LABEL[by.status]}" statusundadır — bitəndə bu task avtomatik In Progress olacaq`}
          </div>
        </div>
        <button className="btn sm" onClick={() => dispatch({ type: 'task/resume', id: task.id })}>▶ İndi davam et</button>
      </div>
    );
  }

  const candidates = state.tasks
    .filter((t) => t.id !== task.id && t.status !== 'done' && t.pausedBy !== task.id)
    .sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);
  const submit = (e) => {
    e.preventDefault();
    if (byId === '__new' ? !newTitle.trim() : !byId) return;
    dispatch(byId === '__new'
      ? { type: 'task/pause', id: task.id, newTitle, newPriority: newPrio, reason }
      : { type: 'task/pause', id: task.id, byId, reason });
    setOpen(false); setById(''); setReason(''); setNewTitle('');
  };
  return (
    <div className="pause-box">
      {waiting.length > 0 && (
        <div className="muted">⚡ Bu task bitənə qədər dayandırılıb: {waiting.map((w) => w.code).join(', ')}</div>
      )}
      {task.status !== 'done' && (open ? (
        <form className="pause-form" onSubmit={submit}>
          <b>⏸ Pauzaya al</b>
          <label>Hansı taska görə? (prioritet iş təyin et)
            <select autoFocus value={byId} onChange={(e) => setById(e.target.value)} required>
              <option value="">— task seç —</option>
              <option value="__new">＋ Yeni prioritet task yarat...</option>
              {candidates.map((t) => (
                <option key={t.id} value={t.id}>[{PRIORITY_LABEL[t.priority]}] {t.code} — {t.title} ({STATUS_LABEL[t.status]})</option>
              ))}
            </select>
          </label>
          {byId === '__new' && (
            <div className="row">
              <input className="grow" autoFocus placeholder="Yeni taskın adı (məs. Prod incident: payment 500)" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} />
              <select value={newPrio} onChange={(e) => setNewPrio(e.target.value)}>
                {['critical', 'high', 'medium', 'low'].map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
              </select>
            </div>
          )}
          <label>Səbəb
            <input placeholder="Məs. prod incident, müştəri təcili istədi..." value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          <div className="row">
            <button className="btn primary sm">⏸ Pauzaya al</button>
            <button type="button" className="btn sm" onClick={() => setOpen(false)}>Ləğv</button>
          </div>
        </form>
      ) : (
        <button className="btn sm" onClick={() => setOpen(true)}>⏸ Başqa taska görə pauzaya al</button>
      ))}
    </div>
  );
}

export default function TaskDetail({ state, task, dispatch, onClose, onOpenSub, autoPause = false }) {
  const [pauseOpen, setPauseOpen] = useState(autoPause);
  const [sub, setSub] = useState('');
  const [subDue, setSubDue] = useState('');
  const [subPrio, setSubPrio] = useState('medium');
  const [hours, setHours] = useState('');
  const [note, setNote] = useState('');
  const [logDate, setLogDate] = useState(today());
  const [tab, setTab] = useState('subtasks');
  const [editId, setEditId] = useState(null);
  const [draft, setDraft] = useState({});

  const beginEdit = (item) => { setEditId(item.id); setDraft({ ...item }); };
  const cancelEdit = () => setEditId(null);
  const saveSub = (e) => {
    e.preventDefault();
    if (!draft.title.trim()) return;
    dispatch({ type: 'sub/update', taskId: task.id, id: editId, patch: { title: draft.title.trim(), dueDate: draft.dueDate, priority: draft.priority || 'medium' } });
    setEditId(null);
  };
  const saveLog = (e) => {
    e.preventDefault();
    dispatch({ type: 'log/update', taskId: task.id, id: editId, patch: { date: draft.date, hours: draft.hours, note: draft.note.trim() } });
    setEditId(null);
  };

  const upd = (patch) => dispatch({ type: 'task/update', id: task.id, patch });
  const history = state.activity.filter((a) => a.taskId === task.id);
  const doneCount = task.subtasks.filter((s) => s.done).length;

  const addSub = (e) => {
    e.preventDefault();
    if (!sub.trim()) return;
    dispatch({ type: 'sub/add', taskId: task.id, title: sub.trim(), dueDate: subDue, priority: subPrio });
    setSub('');
    setSubDue('');
    setSubPrio('medium');
  };

  const addLog = (e) => {
    e.preventDefault();
    if (!hours && !note.trim()) return;
    dispatch({ type: 'log/add', taskId: task.id, hours, note: note.trim(), date: logDate });
    setHours('');
    setNote('');
  };

  const remove = () => {
    if (confirm(`${task.code} silinsin?`)) {
      dispatch({ type: 'task/delete', id: task.id });
      onClose();
    }
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="drawer" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-head">
          <span className="code">{task.code}</span>
          <div className="row">
            <button className="btn danger sm" onClick={remove}>Sil</button>
            <button className="btn sm" onClick={onClose}>✕</button>
          </div>
        </div>

        <input className="title-input" value={task.title} onChange={(e) => upd({ title: e.target.value })} />

        <div className="fields">
          <label>Status
            <select value={task.status} onChange={(e) => (e.target.value === 'paused' && !task.pausedBy ? setPauseOpen(true) : upd({ status: e.target.value }))}>
              {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
            </select>
          </label>
          <label>Prioritet
            <select value={task.priority} onChange={(e) => upd({ priority: e.target.value })}>
              {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
            </select>
          </label>
          <label>Mühit
            <div className="seg env-pick">
              {ENVS.map((e) => (
                <button type="button" key={e} className={(task.env || 'dev') === e ? `on ${e}` : ''} onClick={() => upd({ env: e })}>{ENV_LABEL[e]}</button>
              ))}
            </div>
          </label>
          <label>Layihə
            <select
              value={task.projectId}
              onChange={(e) => {
                const to = state.projects.find((p) => p.id === e.target.value);
                if (to && confirm(`${task.code} və ${task.subtasks.length} mikro task "${to.name}" layihəsinə köçürülsün?\nYeni kod: ${to.key}-${to.seq + 1}`)) {
                  dispatch({ type: 'task/move', id: task.id, projectId: to.id });
                }
              }}
            >
              {state.projects.map((p) => <option key={p.id} value={p.id}>{p.key} — {p.name}</option>)}
            </select>
          </label>
          <label>Yaradılıb
            <input
              type="datetime-local"
              key={task.createdAt}
              defaultValue={toLocalInput(task.createdAt)}
              onBlur={(e) => {
                const v = e.target.value;
                if (v && v !== toLocalInput(task.createdAt)) upd({ createdAt: new Date(v).toISOString() });
              }}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            />
          </label>
          <label>Başlama
            <input type="date" value={task.startDate} onChange={(e) => upd({ startDate: e.target.value })} />
          </label>
          <label>Deadline
            <input type="date" value={task.dueDate} onChange={(e) => upd({ dueDate: e.target.value })} />
          </label>
          <label>Təxmini (saat)
            <input type="number" min="0" step="0.5" value={task.estimate} onChange={(e) => upd({ estimate: Number(e.target.value) })} />
          </label>
          <label>Sərf olunub
            <div className="stat">{totalHours(task)}s {task.estimate > 0 && <span className="muted">/ {task.estimate}s</span>}</div>
          </label>
        </div>

        <PauseBox state={state} task={task} dispatch={dispatch} open={pauseOpen} setOpen={setPauseOpen} />

        <label className="block">Təsvir / Qeydlər (endpoint, SQL, branch və s.)
          <textarea rows={5} value={task.description} onChange={(e) => upd({ description: e.target.value })} placeholder="Məs: POST /api/v1/orders, branch feature/order-sync ..." />
        </label>

        <div className="dates muted">
          Yaradılıb: {fmt(task.createdAt)} · Yenilənib: {fmt(task.updatedAt)}
          {task.doneAt && <> · Bitib: {fmt(task.doneAt)}</>}
        </div>

        <div className="tabs">
          <button className={tab === 'subtasks' ? 'on' : ''} onClick={() => { setTab('subtasks'); cancelEdit(); }}>Mikro tasklar ({doneCount}/{task.subtasks.length})</button>
          <button className={tab === 'worklog' ? 'on' : ''} onClick={() => { setTab('worklog'); cancelEdit(); }}>Work log ({task.worklogs.length})</button>
          <button className={tab === 'history' ? 'on' : ''} onClick={() => setTab('history')}>Tarixçə ({history.length})</button>
        </div>

        {tab === 'subtasks' && (
          <div>
            {task.subtasks.length > 0 && <div className="sp-head"><b>{Math.round((doneCount / task.subtasks.length) * 100)}%</b> <span className="muted">{doneCount}/{task.subtasks.length} tamamlanıb</span></div>}
            {task.subtasks.length > 0 && <div className="bar big"><div style={{ width: `${(doneCount / task.subtasks.length) * 100}%` }} /></div>}
            <ul className="subs">
              {task.subtasks.map((s) =>
                editId === s.id ? (
                  <li key={s.id}>
                    <form className="inline-form grow" onSubmit={saveSub}>
                      <input autoFocus value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} onKeyDown={(e) => e.key === 'Escape' && cancelEdit()} />
                      <select value={draft.priority || 'medium'} onChange={(e) => setDraft({ ...draft, priority: e.target.value })}>
                        {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
                      </select>
                      <input type="date" value={draft.dueDate} onChange={(e) => setDraft({ ...draft, dueDate: e.target.value })} />
                      <button className="btn primary sm">✓</button>
                      <button type="button" className="btn sm" onClick={cancelEdit}>✕</button>
                    </form>
                  </li>
                ) : (
                  <li key={s.id} className={s.done ? 'done' : ''}>
                    <input type="checkbox" checked={s.done} onChange={() => dispatch({ type: 'sub/toggle', taskId: task.id, id: s.id })} />
                    <span className={`prio ${s.priority || 'medium'}`}>{PRIORITY_LABEL[s.priority || 'medium']}</span>
                    <span className="grow sub-link" onClick={() => onOpenSub?.(s.id)} onDoubleClick={() => beginEdit(s)} title="Ayrıca açmaq üçün klik · redaktə üçün iki dəfə klik">{s.title}</span>
                    <span className={`status ${subStatusOf(s)}`}>{STATUS_LABEL[subStatusOf(s)]}</span>
                    {s.dueDate && (
                      <span className={`due ${!s.done && s.dueDate < today() ? 'late' : !s.done && s.dueDate === today() ? 'now' : ''}`}>📅 {fmtDate(s.dueDate)}</span>
                    )}
                    {s.doneAt && <span className="muted">✓ {fmt(s.doneAt)}</span>}
                    <button className="x" title="Redaktə" onClick={() => beginEdit(s)}>✎</button>
                    <button className="x" title="Sil" onClick={() => confirm('Mikro task silinsin?') && dispatch({ type: 'sub/delete', taskId: task.id, id: s.id })}>×</button>
                  </li>
                )
              )}
            </ul>
            <form className="inline-form" onSubmit={addSub}>
              <input placeholder="Mikro task əlavə et..." value={sub} onChange={(e) => setSub(e.target.value)} />
              <select value={subPrio} onChange={(e) => setSubPrio(e.target.value)} title="Prioritet">
                {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
              </select>
              <input type="date" value={subDue} onChange={(e) => setSubDue(e.target.value)} title="Deadline" />
              <button className="btn primary">+</button>
            </form>
          </div>
        )}

        {tab === 'worklog' && (
          <div>
            <form className="inline-form" onSubmit={addLog}>
              <input type="date" value={logDate} onChange={(e) => setLogDate(e.target.value)} />
              <input type="number" min="0" step="0.25" placeholder="Saat" style={{ width: 80 }} value={hours} onChange={(e) => setHours(e.target.value)} />
              <input placeholder="Nə etdin? (məs. migration yazıldı)" value={note} onChange={(e) => setNote(e.target.value)} />
              <button className="btn primary">Log</button>
            </form>
            <ul className="logs">
              {task.worklogs.map((w) =>
                editId === w.id ? (
                  <li key={w.id}>
                    <form className="inline-form grow" onSubmit={saveLog}>
                      <input type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} />
                      <input type="number" min="0" step="0.25" style={{ width: 80 }} value={draft.hours} onChange={(e) => setDraft({ ...draft, hours: e.target.value })} />
                      <input autoFocus value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} onKeyDown={(e) => e.key === 'Escape' && cancelEdit()} />
                      <button className="btn primary sm">✓</button>
                      <button type="button" className="btn sm" onClick={cancelEdit}>✕</button>
                    </form>
                  </li>
                ) : (
                  <li key={w.id}>
                    <b>{fmtDate(w.date)}</b> <span className="hours">{w.hours}s</span>
                    <span className="grow" onDoubleClick={() => beginEdit(w)}>{w.note}</span>
                    <button className="x" title="Redaktə" onClick={() => beginEdit(w)}>✎</button>
                    <button className="x" title="Sil" onClick={() => confirm('Log silinsin?') && dispatch({ type: 'log/delete', taskId: task.id, id: w.id })}>×</button>
                  </li>
                )
              )}
            </ul>
          </div>
        )}

        {tab === 'history' && (
          <ul className="timeline">
            {history.map((h) => (
              <li key={h.id}><span className="muted">{fmt(h.at)}</span> {h.text}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
