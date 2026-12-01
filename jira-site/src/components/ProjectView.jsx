import { useRef, useState } from 'react';
import { addDays, DEFAULT_DEADLINE_DAYS, subStatusOf, STATUSES, STATUS_LABEL, PRIORITIES, PRIORITY_LABEL, ENVS, ENV_LABEL, totalHours, isOverdue, fmt, fmtDate } from '../store.js';

function nowLocal() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

// micro task as its own board card, linked to (and constrained by) its parent task
function SubCard({ sub, parent, onOpen, onDragStart }) {
  const frozen = parent.status === 'paused';
  const st = subStatusOf(sub);
  const late = !sub.done && sub.dueDate && sub.dueDate < new Date().toISOString().slice(0, 10);
  return (
    <div
      className={`card sub-card ${frozen ? 'frozen' : ''} ${st === 'done' ? 'is-done' : ''}`}
      draggable={!frozen}
      onDragStart={onDragStart}
      onClick={onOpen}
      title={frozen ? `${parent.code} pauzadadır — mikro task dayandırılıb` : `Əsas task: ${parent.code} ${parent.title}`}
    >
      <div className="sub-parent">
        <span>↳ {parent.code}</span> <span className="muted">{parent.title}</span>
        <span className={`status-dot ${parent.status}`} title={`Əsas task: ${STATUS_LABEL[parent.status]}`}>{STATUS_LABEL[parent.status]}</span>
      </div>
      <div className="card-top">
        <span className="sub-title">☑ {sub.title}</span>
        <span className={`prio ${sub.priority || 'medium'}`}>{PRIORITY_LABEL[sub.priority || 'medium']}</span>
      </div>
      <div className="card-meta">
        <span className="tag-micro">mikro task</span>
        {sub.dueDate && <span className={late ? 'late' : ''}>📅 {fmtDate(sub.dueDate)}</span>}
        {frozen && <span className="late">⏸ əsas task pauzada</span>}
      </div>
    </div>
  );
}

export function EnvBadge({ env = 'dev' }) {
  return <span className={`env ${env}`}>{ENV_LABEL[env]}</span>;
}

function CardSubtasks({ task, dispatch, onOpenSub }) {
  const [open, setOpen] = useState(true);
  const [txt, setTxt] = useState('');
  const stop = (e) => e.stopPropagation();
  const add = (e) => {
    e.preventDefault();
    if (!txt.trim()) return;
    dispatch({ type: 'sub/add', taskId: task.id, title: txt.trim(), dueDate: '', priority: 'medium' });
    setTxt('');
  };
  return (
    <div className="card-subs" onClick={stop} draggable onDragStart={(e) => e.preventDefault()}>
      <button className="card-subs-toggle" onClick={() => setOpen(!open)}>
        {open ? '▾' : '▸'} Mikro tasklar ({task.subtasks.filter((s) => s.done).length}/{task.subtasks.length})
      </button>
      {open && (
        <>
          <ul>
            {task.subtasks.map((s) => (
              <li key={s.id} className={s.done ? 'done' : ''}>
                <label>
                  <input type="checkbox" checked={s.done} onChange={() => dispatch({ type: 'sub/toggle', taskId: task.id, id: s.id })} />
                  <span className={`dot ${s.priority || 'medium'}`} title={PRIORITY_LABEL[s.priority || 'medium']} />
                  <span className="grow sub-link" title="Ayrıca aç" onClick={(e) => { e.preventDefault(); onOpenSub?.(s.id); }}>{s.title}</span>
                  {s.dueDate && <small className="muted">{fmtDate(s.dueDate)}</small>}
                </label>
              </li>
            ))}
          </ul>
          <form onSubmit={add}>
            <input placeholder="+ mikro task (Enter)" value={txt} onChange={(e) => setTxt(e.target.value)} />
          </form>
        </>
      )}
    </div>
  );
}

export function TaskCard({ task, projectName, pausedByCode, onOpen, onOpenSub, onDragStart, dispatch }) {
  const done = task.subtasks.filter((s) => s.done).length;
  return (
    <div className={`card ${isOverdue(task) ? 'overdue' : ''} ${task.pausedBy ? 'paused' : ''} env-${task.env || 'dev'}`} draggable onDragStart={onDragStart} onClick={onOpen}>
      <div className="card-top">
        <span className="code">{task.code}</span>
        <span className="row tight">
          <EnvBadge env={task.env} />
          <span className={`prio ${task.priority}`}>{PRIORITY_LABEL[task.priority]}</span>
        </span>
      </div>
      <div className="card-title">{task.title}</div>
      {task.pausedBy && (
        <div className="pause-tag" title={task.pauseReason || ''}>
          ⏸ Pauza: <b>{pausedByCode || '?'}</b> taskına görə{task.pauseReason ? ` · ${task.pauseReason}` : ''}
        </div>
      )}
      <div className="card-info">
        <span title="Layihə">📁 {projectName}</span>
        <span title={`Yaradılıb: ${fmt(task.createdAt)}`}>🕓 {fmt(task.createdAt)}</span>
      </div>
      <div className="card-meta">
        {task.subtasks.length > 0 && <span>☑ {done}/{task.subtasks.length} · {Math.round((done / task.subtasks.length) * 100)}%</span>}
        {totalHours(task) > 0 && <span>⏱ {totalHours(task)}s</span>}
        {task.dueDate && <span>📅 {fmtDate(task.dueDate)}</span>}
      </div>
      {task.subtasks.length > 0 && (
        <div className="bar"><div style={{ width: `${(done / task.subtasks.length) * 100}%` }} /></div>
      )}
      {dispatch && <CardSubtasks task={task} dispatch={dispatch} onOpenSub={onOpenSub} />}
    </div>
  );
}

export default function ProjectView({ state, project, isFocus = false, dispatch, onOpenTask, onDeleted }) {
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState('medium');
  const [dueDate, setDueDate] = useState('');
  const [createdAt, setCreatedAt] = useState(''); // '' = now
  const [dueTouched, setDueTouched] = useState(false);
  const autoDue = addDays((createdAt || nowLocal()).slice(0, 10), DEFAULT_DEADLINE_DAYS);
  const effDue = dueTouched ? dueDate : autoDue;
  const [env, setEnv] = useState('dev');
  const [envFilter, setEnvFilter] = useState('all');
  const [view, setView] = useState('board');
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({});
  const [titleErr, setTitleErr] = useState(false);
  const titleRef = useRef(null);
  const [kind, setKind] = useState('task'); // 'task' | 'sub'
  const [parentId, setParentId] = useState('');
  const [parentErr, setParentErr] = useState(false);
  const [showSubs, setShowSubs] = useState(() => {
    try { return localStorage.getItem('jira-board-subs') !== '0'; } catch { return true; }
  });
  const toggleSubs = (v) => {
    setShowSubs(v);
    try { localStorage.setItem('jira-board-subs', v ? '1' : '0'); } catch { /* ignore */ }
  };

  const startEdit = () => {
    setForm({ name: project.name, key: project.key, description: project.description || '' });
    setEditing(true);
  };
  const saveEdit = (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.key.trim()) return;
    dispatch({ type: 'project/update', id: project.id, patch: { name: form.name.trim(), key: form.key.trim(), description: form.description } });
    setEditing(false);
  };

  const tasks = state.tasks
    .filter((t) => t.projectId === project.id)
    .filter((t) => envFilter === 'all' || (t.env || 'dev') === envFilter)
    .filter((t) => !q || (t.title + t.code).toLowerCase().includes(q.toLowerCase()));

  const add = (e) => {
    e.preventDefault();
    if (!title.trim()) {
      setTitleErr(true);
      titleRef.current?.focus();
      return;
    }
    if (kind === 'sub') {
      if (!parentId) { setParentErr(true); return; }
      dispatch({ type: 'sub/add', taskId: parentId, title: title.trim(), priority, dueDate: dueTouched ? dueDate : '' });
      setTitle('');
      setDueDate('');
      setDueTouched(false);
      setQ('');
      if (!showSubs) toggleSubs(true);
      if (view !== 'board') setView('board');
      return;
    }
    dispatch({ type: 'task/add', projectId: project.id, title: title.trim(), priority, dueDate: effDue, env, createdAt: createdAt ? new Date(createdAt).toISOString() : undefined });
    setTitle('');
    setDueDate('');
    setCreatedAt('');
    setDueTouched(false);
    setQ(''); // so the new task isn't hidden by an active search / filter
    if (envFilter !== 'all' && envFilter !== env) setEnvFilter('all');
    if (view !== 'board') setView('board');
  };

  const drop = (status) => (e) => {
    const id = e.dataTransfer.getData('text/plain');
    if (!id) return;
    if (id.startsWith('sub:')) {
      const [, taskId, subId] = id.split(':');
      const parent = state.tasks.find((x) => x.id === taskId);
      if (status === 'paused') return; // micro tasks follow the parent's pause
      if (parent?.status === 'paused') {
        alert(`${parent.code} pauzadadır — mikro taskları dəyişmək olmur. Əvvəlcə əsas taskı davam etdir.`);
        return;
      }
      dispatch({ type: 'sub/move', taskId, id: subId, status });
      return;
    }
    const t = state.tasks.find((x) => x.id === id);
    if (status === 'paused' && !t?.pausedBy) onOpenTask(id, { pause: true }); // ask which task + reason
    else dispatch({ type: 'task/update', id, patch: { status } });
  };

  const del = () => {
    if (confirm(`"${project.name}" və bütün taskları silinsin?`)) {
      dispatch({ type: 'project/delete', id: project.id });
      onDeleted();
    }
  };

  const hours = tasks.reduce((s, t) => s + totalHours(t), 0);

  return (
    <div>
      <header className="page-head">
        <div>
          <h1><span className="pkey big">{project.key}</span> {project.name}</h1>
          <div className="muted">
            Yaradılıb: {fmt(project.createdAt)} · {tasks.length} task · {hours} saat
          </div>
        </div>
        <div className="row">
          <input className="search" placeholder="Axtar..." value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="seg" title="Mühit filtri">
            {['all', ...ENVS].map((e) => (
              <button key={e} className={envFilter === e ? 'on' : ''} onClick={() => setEnvFilter(e)}>
                {e === 'all' ? 'Hamısı' : ENV_LABEL[e]}
              </button>
            ))}
          </div>
          <div className="seg">
            <button className={view === 'board' ? 'on' : ''} onClick={() => setView('board')}>Board</button>
            <button className={view === 'list' ? 'on' : ''} onClick={() => setView('list')}>List</button>
          </div>
          <button
            className={`btn ${isFocus ? 'focus-on' : ''}`}
            onClick={() => dispatch({ type: 'workspace/focus', projectId: isFocus ? null : project.id })}
          >
            🎯 {isFocus ? 'Fokusdadır' : 'Fokusla'}
          </button>
          <button className="btn" onClick={startEdit}>✎ Redaktə</button>
          <button className="btn danger" onClick={del}>Sil</button>
        </div>
      </header>

      {project.description && !editing && <p className="proj-desc">{project.description}</p>}

      {editing && (
        <form className="edit-panel" onSubmit={saveEdit}>
          <div className="row">
            <label>Ad<input autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            <label>Açar<input maxLength={6} value={form.key} onChange={(e) => setForm({ ...form, key: e.target.value })} /></label>
          </div>
          <label>Təsvir<textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
          {form.key.toUpperCase() !== project.key && <div className="muted">Açar dəyişəndə bütün task kodları da yenilənəcək ({project.key}-1 → {form.key.toUpperCase()}-1).</div>}
          <div className="row">
            <button className="btn primary">Yadda saxla</button>
            <button type="button" className="btn" onClick={() => setEditing(false)}>Ləğv</button>
          </div>
        </form>
      )}

      <form className={`quick-add ${kind === 'sub' ? 'sub-mode' : ''}`} onSubmit={add} noValidate>
        <div className="seg kind-pick" title="Nə yaradılır?">
          <button type="button" className={kind === 'task' ? 'on' : ''} onClick={() => setKind('task')}>Task</button>
          <button type="button" className={kind === 'sub' ? 'on' : ''} onClick={() => setKind('sub')}>Mikro task</button>
        </div>
        {kind === 'sub' && (
          <label className="qa-field" title="Mikro task hansı taska aiddir?">
            <span>Əsas task</span>
            <select
              className={parentErr ? 'invalid' : ''}
              value={parentId}
              onChange={(e) => { setParentId(e.target.value); setParentErr(false); }}
            >
              <option value="">{parentErr ? '⚠ Əsas task seç!' : '— əsas task seç —'}</option>
              {state.tasks.filter((t) => t.projectId === project.id && t.status !== 'done').map((t) => (
                <option key={t.id} value={t.id}>{t.code} — {t.title}{t.status === 'paused' ? ' (pauza)' : ''}</option>
              ))}
            </select>
          </label>
        )}
        <input
          ref={titleRef}
          className={`grow ${titleErr ? 'invalid' : ''}`}
          placeholder={titleErr ? 'Əvvəlcə başlığı yaz!' : kind === 'sub' ? 'Yeni mikro task... (Enter)' : 'Yeni task başlığı... (Enter)'}
          value={title}
          onChange={(e) => { setTitle(e.target.value); setTitleErr(false); }}
        />
        {kind === 'task' && <div className="seg env-pick" title="Mühit">
          {ENVS.map((e) => (
            <button type="button" key={e} className={env === e ? `on ${e}` : ''} onClick={() => setEnv(e)}>{ENV_LABEL[e]}</button>
          ))}
        </div>}
        <select value={priority} onChange={(e) => setPriority(e.target.value)} title="Prioritet">
          {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
        </select>
        {kind === 'task' && (
          <label className="qa-field" title="Yaradılma tarixi (boş = indi)">
            <span>Yaradılıb</span>
            <input type="datetime-local" value={createdAt || nowLocal()} onChange={(e) => setCreatedAt(e.target.value)} />
          </label>
        )}
        <label className="qa-field" title="Deadline">
          <span>Deadline {kind === 'task' && !dueTouched && <small className="muted">(+3 həftə)</small>}</span>
          <input type="date" value={kind === 'task' ? effDue : dueDate} onChange={(e) => { setDueTouched(true); setDueDate(e.target.value); }} />
        </label>
        <button type="submit" className="btn primary">{kind === 'sub' ? '+ Mikro task' : '+ Task'}</button>
      </form>

      {view === 'board' && (
        <label className="subs-toggle">
          <input type="checkbox" checked={showSubs} onChange={(e) => toggleSubs(e.target.checked)} />
          Mikro taskları board-da ayrıca kart kimi göstər
        </label>
      )}

      {view === 'board' ? (
        <div className="board">
          {STATUSES.map((s) => {
            const col = tasks.filter((t) => t.status === s);
            const subs = showSubs && s !== 'paused'
              ? tasks.flatMap((t) => t.subtasks.filter((x) => subStatusOf(x) === s).map((x) => ({ sub: x, parent: t })))
              : [];
            return (
              <div key={s} className={`col col-${s}`} onDragOver={(e) => e.preventDefault()} onDrop={drop(s)}>
                <div className="col-head">{STATUS_LABEL[s]} <span>{col.length}{subs.length > 0 && <small className="muted"> + {subs.length} mikro</small>}</span></div>
                {col.map((t) => (
                  <TaskCard key={t.id} task={t} projectName={project.name} pausedByCode={state.tasks.find((x) => x.id === t.pausedBy)?.code} dispatch={showSubs ? null : dispatch} onOpen={() => onOpenTask(t.id)} onOpenSub={(sid) => onOpenTask(t.id, { sub: sid })} onDragStart={(e) => e.dataTransfer.setData('text/plain', t.id)} />
                ))}
                {subs.map(({ sub, parent }) => (
                  <SubCard key={sub.id} sub={sub} parent={parent} onOpen={() => onOpenTask(parent.id, { sub: sub.id })}
                    onDragStart={(e) => e.dataTransfer.setData('text/plain', `sub:${parent.id}:${sub.id}`)} />
                ))}
              </div>
            );
          })}
        </div>
      ) : (
        <table className="table">
          <thead>
            <tr><th>Kod</th><th>Başlıq</th><th>Mühit</th><th>Layihə</th><th>Status</th><th>Prioritet</th><th>Yaradılıb</th><th>Başlama</th><th>Deadline</th><th>Mikro</th><th>Saat</th><th>Yenilənib</th></tr>
          </thead>
          <tbody>
            {tasks.map((t) => (
              <tr key={t.id} onClick={() => onOpenTask(t.id)} className={isOverdue(t) ? 'overdue' : ''}>
                <td className="code">{t.code}</td>
                <td>{t.title}</td>
                <td><EnvBadge env={t.env} /></td>
                <td>{project.name}</td>
                <td><span className={`status ${t.status}`}>{STATUS_LABEL[t.status]}</span></td>
                <td><span className={`prio ${t.priority}`}>{PRIORITY_LABEL[t.priority]}</span></td>
                <td className="muted">{fmt(t.createdAt)}</td>
                <td>{fmtDate(t.startDate)}</td>
                <td>{fmtDate(t.dueDate)}</td>
                <td>{t.subtasks.filter((x) => x.done).length}/{t.subtasks.length}</td>
                <td>{totalHours(t)}</td>
                <td className="muted">{fmt(t.updatedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
