import { useState } from 'react';
import {
  totalHours, isOverdue, fmt, fmtDate, today, computeAlerts, nextSteps,
  STATUSES, STATUS_LABEL, ENV_LABEL, PRIORITIES, PRIORITY_LABEL, PRIORITY_RANK, ALERT_LEVEL, SOON_DAYS,
} from '../store.js';

function FocusPanel({ state, focus, projects, dispatch, onOpenTask, onOpenProject }) {
  if (!focus) {
    return (
      <section className="panel focus empty-focus">
        <div className="panel-head">
          <h3>🎯 Fokus layihə seçilməyib</h3>
          <select value="" onChange={(e) => e.target.value && dispatch({ type: 'workspace/focus', projectId: e.target.value })}>
            <option value="">Layihə seç...</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.key} — {p.name}</option>)}
          </select>
        </div>
        <div className="muted">Bir layihəni fokus et: onun ən prioritetli işləri burada "növbəti addımlar" kimi görünəcək.</div>
      </section>
    );
  }

  const all = state.tasks.filter((t) => t.projectId === focus.id);
  const done = all.filter((t) => t.status === 'done').length;
  const pct = all.length ? Math.round((done / all.length) * 100) : 0;
  const steps = nextSteps(state, focus.id, 5);
  const late = all.filter(isOverdue).length;

  return (
    <section className="panel focus">
      <div className="panel-head">
        <h3>
          🎯 Fokus: <span className="pkey">{focus.key}</span> {focus.name}
        </h3>
        <div className="row">
          <span className="muted">{done}/{all.length} task · {pct}%</span>
          <div className="bar inline"><div style={{ width: `${pct}%` }} /></div>
          {late > 0 && <span className="lvl overdue">{late} gecikmiş</span>}
          <button className="btn sm" onClick={() => onOpenProject(focus.id)}>Board →</button>
          <select value={focus.id} onChange={(e) => dispatch({ type: 'workspace/focus', projectId: e.target.value || null })} title="Fokusu dəyiş">
            {projects.map((p) => <option key={p.id} value={p.id}>{p.key} — {p.name}</option>)}
            <option value="">✕ Fokusu götür</option>
          </select>
        </div>
      </div>

      <div className="steps-title">Növbəti addımlar (prioritetə görə)</div>
      {steps.length ? (
        <ol className="steps">
          {steps.map(({ task: t, subs }, i) => (
            <li key={t.id} className={i === 0 ? 'first' : ''}>
              <div className="step-head" onClick={() => onOpenTask(t)}>
                <span className="step-no">{i + 1}</span>
                <span className={`prio ${t.priority}`}>{PRIORITY_LABEL[t.priority]}</span>
                <span className="code">{t.code}</span>
                <b className="grow">{t.title}</b>
                <span className={`status ${t.status}`}>{STATUS_LABEL[t.status]}</span>
                {t.dueDate && <span className={isOverdue(t) ? 'late-text' : 'muted'}>📅 {fmtDate(t.dueDate)}</span>}
                {t.status === 'todo' && (
                  <button className="btn sm" onClick={(e) => { e.stopPropagation(); dispatch({ type: 'task/update', id: t.id, patch: { status: 'in_progress' } }); }}>▶ Başla</button>
                )}
              </div>
              {subs.length > 0 && (
                <ul className="step-subs">
                  {subs.slice(0, 4).map((s) => (
                    <li key={s.id}>
                      <input type="checkbox" onChange={() => dispatch({ type: 'sub/toggle', taskId: t.id, id: s.id })} />
                      <span className={`prio ${s.priority || 'medium'}`}>{PRIORITY_LABEL[s.priority || 'medium']}</span>
                      <span className="grow">{s.title}</span>
                      {s.dueDate && <span className={s.dueDate < today() ? 'late-text' : 'muted'}>{fmtDate(s.dueDate)}</span>}
                    </li>
                  ))}
                  {subs.length > 4 && <li className="muted">+{subs.length - 4} mikro task daha</li>}
                </ul>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <div className="muted pad">Bu layihədə açıq task yoxdur 🎉</div>
      )}
    </section>
  );
}

function AlertsPanel({ alerts, pkey, onOpenTask }) {
  const [filter, setFilter] = useState('all');
  const canNotify = typeof Notification !== 'undefined';
  const [perm, setPerm] = useState(canNotify ? Notification.permission : 'unsupported');
  const shown = filter === 'all' ? alerts : alerts.filter((a) => a.level === filter);
  const count = (lv) => alerts.filter((a) => a.level === lv).length;

  return (
    <section className="panel alerts">
      <div className="panel-head">
        <h3>🔔 Xəbərdarlıqlar <span className="muted">({alerts.length})</span></h3>
        <div className="row">
          <div className="seg sm">
            <button className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>Hamısı</button>
            {Object.keys(ALERT_LEVEL).map((lv) => (
              <button key={lv} className={filter === lv ? 'on' : ''} onClick={() => setFilter(lv)}>
                {ALERT_LEVEL[lv]} {count(lv)}
              </button>
            ))}
          </div>
          {perm === 'default' && (
            <button className="btn sm" onClick={() => Notification.requestPermission().then(setPerm)}>🔔 Bildirişləri aç</button>
          )}
        </div>
      </div>
      {shown.length ? (
        <ul className="alert-list">
          {shown.map((a) => (
            <li key={a.kind + a.id} className={`alert ${a.level}`} onClick={() => onOpenTask(a.task)}>
              <span className={`lvl ${a.level}`}>{ALERT_LEVEL[a.level]}</span>
              <span className={`prio ${a.priority}`}>{PRIORITY_LABEL[a.priority]}</span>
              <span className="kind">{a.kind === 'task' ? 'Task' : 'Mikro'}</span>
              <span className="pkey">{pkey(a.task.projectId)}</span>
              <span className="grow">
                {a.kind === 'sub' && <span className="code">{a.task.code} › </span>}
                {a.kind === 'task' && <span className="code">{a.task.code} </span>}
                {a.title}
              </span>
              <span className="muted">📅 {fmtDate(a.due)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="muted pad">Xəbərdarlıq yoxdur 🎉 (gecikmiş, bu gün və ya {SOON_DAYS} gün ərzində bitən iş yoxdur)</div>
      )}
    </section>
  );
}

function ProjectsOverview({ projects, tasks, onOpenTask, onOpenProject }) {
  const [open, setOpen] = useState({});
  const [status, setStatus] = useState('open');
  const [prio, setPrio] = useState('all');
  const [sort, setSort] = useState('priority');

  const filterTasks = (list) =>
    list
      .filter((t) => (status === 'all' ? true : status === 'open' ? t.status !== 'done' : t.status === status))
      .filter((t) => prio === 'all' || t.priority === prio)
      .sort((a, b) =>
        sort === 'priority'
          ? PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || (a.dueDate || '9').localeCompare(b.dueDate || '9')
          : sort === 'due'
            ? (a.dueDate || '9').localeCompare(b.dueDate || '9')
            : b.updatedAt.localeCompare(a.updatedAt)
      );

  const allOpen = projects.length > 0 && projects.every((p) => open[p.id] !== false);

  return (
    <section className="panel">
      <div className="panel-head">
        <h3>🗂 Layihələr və tasklar</h3>
        <div className="row filters">
          <label>Status
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="open">Açıq olanlar</option>
              <option value="all">Hamısı</option>
              {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
            </select>
          </label>
          <label>Prioritet
            <select value={prio} onChange={(e) => setPrio(e.target.value)}>
              <option value="all">Hamısı</option>
              {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
            </select>
          </label>
          <label>Sırala
            <select value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="priority">Prioritet</option>
              <option value="due">Deadline</option>
              <option value="updated">Son yenilənən</option>
            </select>
          </label>
          <button className="btn sm" onClick={() => setOpen(Object.fromEntries(projects.map((p) => [p.id, !allOpen])))}>
            {allOpen ? 'Hamısını bağla' : 'Hamısını aç'}
          </button>
        </div>
      </div>

      {!projects.length && <div className="muted pad">Layihə yoxdur.</div>}

      {projects.map((p) => {
        const all = tasks.filter((t) => t.projectId === p.id);
        const done = all.filter((t) => t.status === 'done').length;
        const late = all.filter(isOverdue).length;
        const hours = all.reduce((s, t) => s + totalHours(t), 0);
        const pct = all.length ? Math.round((done / all.length) * 100) : 0;
        const list = filterTasks(all);
        const isOpen = open[p.id] !== false;
        return (
          <div key={p.id} className="proj-block">
            <div className="proj-row" onClick={() => setOpen({ ...open, [p.id]: !isOpen })}>
              <span className="caret">{isOpen ? '▾' : '▸'}</span>
              <span className="pkey">{p.key}</span>
              <b className="grow">{p.name}</b>
              <span className="muted">{done}/{all.length} task</span>
              <div className="bar inline"><div style={{ width: `${pct}%` }} /></div>
              <span className="muted">{pct}%</span>
              <span className="muted">⏱ {hours}s</span>
              {late > 0 && <span className="lvl overdue">{late} gecikmiş</span>}
              <button className="btn sm" onClick={(e) => { e.stopPropagation(); onOpenProject(p.id); }}>Aç →</button>
            </div>
            {isOpen && (
              list.length ? (
                <table className="table compact">
                  <thead>
                    <tr><th>Kod</th><th>Başlıq</th><th>Mühit</th><th>Yaradılıb</th><th>Status</th><th>Prioritet</th><th>Deadline</th><th>Mikro tasklar</th><th>Saat</th></tr>
                  </thead>
                  <tbody>
                    {list.map((t) => {
                      const sd = t.subtasks.filter((s) => s.done).length;
                      return (
                        <tr key={t.id} onClick={() => onOpenTask(t)} className={isOverdue(t) ? 'overdue' : ''}>
                          <td className="code">{t.code}</td>
                          <td>{t.title}</td>
                          <td><span className={`env ${t.env || 'dev'}`}>{ENV_LABEL[t.env || 'dev']}</span></td>
                          <td className="muted">{fmt(t.createdAt)}</td>
                          <td><span className={`status ${t.status}`}>{STATUS_LABEL[t.status]}</span></td>
                          <td><span className={`prio ${t.priority}`}>{PRIORITY_LABEL[t.priority]}</span></td>
                          <td className={isOverdue(t) ? 'late-text' : ''}>{fmtDate(t.dueDate)}</td>
                          <td>
                            {t.subtasks.length ? (
                              <div className="row">
                                <div className="bar inline"><div style={{ width: `${(sd / t.subtasks.length) * 100}%` }} /></div>
                                <span className="muted">{sd}/{t.subtasks.length}</span>
                              </div>
                            ) : <span className="muted">—</span>}
                          </td>
                          <td>{totalHours(t)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : <div className="muted pad indent">Bu filtrə uyğun task yoxdur.</div>
            )}
          </div>
        );
      })}
    </section>
  );
}

export default function Dashboard({ state, focus, dispatch, onOpenTask, onOpenProject }) {
  const [onlyFocus, setOnlyFocus] = useState(() => {
    try { return localStorage.getItem('jira-only-focus') === '1'; } catch { return false; }
  });
  const toggleOnlyFocus = (v) => {
    setOnlyFocus(v);
    try { localStorage.setItem('jira-only-focus', v ? '1' : '0'); } catch { /* ignore */ }
  };
  const { tasks: allTasks, projects: allProjects, activity } = state;
  const narrow = onlyFocus && focus;
  const projects = narrow ? allProjects.filter((p) => p.id === focus.id) : allProjects;
  const tasks = narrow ? allTasks.filter((t) => t.projectId === focus.id) : allTasks;
  const open = tasks.filter((t) => t.status !== 'done');
  const overdue = tasks.filter(isOverdue);
  const inProgress = tasks.filter((t) => t.status === 'in_progress');
  const alerts = computeAlerts({ ...state, tasks });
  const critical = open.filter((t) => t.priority === 'critical').length;
  const subTotal = tasks.reduce((a, t) => a + t.subtasks.length, 0);
  const subDone = tasks.reduce((a, t) => a + t.subtasks.filter((s) => s.done).length, 0);
  const subPct = subTotal ? Math.round((subDone / subTotal) * 100) : 0;

  // last 7 days hours
  const days = [...Array(7)].map((_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    return d.toISOString().slice(0, 10);
  });
  const perDay = days.map((d) => ({
    d,
    h: tasks.reduce((s, t) => s + t.worklogs.filter((w) => w.date === d).reduce((a, w) => a + w.hours, 0), 0),
  }));
  const maxH = Math.max(1, ...perDay.map((x) => x.h));
  const weekTotal = perDay.reduce((s, x) => s + x.h, 0);
  const pkey = (id) => allProjects.find((p) => p.id === id)?.key || '';

  return (
    <div>
      <header className="page-head">
        <div>
          <h1>Dashboard</h1>
          <div className="muted">Bu gün: {fmtDate(today())}</div>
        </div>
        {focus && (
          <label className="focus-toggle">
            <input type="checkbox" checked={onlyFocus} onChange={(e) => toggleOnlyFocus(e.target.checked)} />
            Yalnız fokus layihəni göstər
          </label>
        )}
      </header>

      {allProjects.length > 0 && (
        <FocusPanel state={state} focus={focus} projects={allProjects} dispatch={dispatch} onOpenTask={onOpenTask} onOpenProject={onOpenProject} />
      )}
      <div className="stats">
        <div className="stat-card"><b>{projects.length}</b><span>Layihə</span></div>
        <div className="stat-card"><b>{open.length}</b><span>Açıq task</span></div>
        <div className="stat-card"><b>{inProgress.length}</b><span>In progress</span></div>
        <div className={`stat-card ${critical ? 'warn' : ''}`}><b>{critical}</b><span>Kritik (açıq)</span></div>
        <div className={`stat-card ${overdue.length ? 'warn' : ''}`}><b>{overdue.length}</b><span>Gecikmiş</span></div>
        <div className="stat-card"><b>{subPct}%</b><span>Mikro task ({subDone}/{subTotal})</span></div>
        <div className="stat-card"><b>{weekTotal}</b><span>Saat (7 gün)</span></div>
      </div>

      {!projects.length && <div className="empty">Başlamaq üçün soldan <b>+ Yeni layihə</b> yarat.</div>}

      <AlertsPanel alerts={alerts} pkey={pkey} onOpenTask={onOpenTask} />
      <SubtaskProgress projects={projects} tasks={tasks} dispatch={dispatch} onOpenTask={onOpenTask} />
      <ProjectsOverview projects={projects} tasks={tasks} onOpenTask={onOpenTask} onOpenProject={onOpenProject} />

      <div className="grid2">
        <section className="panel">
          <h3>⏱ Son 7 gün</h3>
          <div className="chart">
            {perDay.map((x) => (
              <div key={x.d} className="chart-col" title={`${x.d}: ${x.h}s`}>
                <div className="chart-bar" style={{ height: `${(x.h / maxH) * 100}%` }}><span>{x.h || ''}</span></div>
                <small>{x.d.slice(5)}</small>
              </div>
            ))}
          </div>
        </section>
        <section className="panel">
          <h3>🕘 Son fəaliyyət</h3>
          <ul className="timeline scroll">
            {activity.slice(0, 30).map((a) => (
              <li key={a.id}><span className="muted">{fmt(a.at)}</span> <span className="pkey">{pkey(a.projectId)}</span> {a.text}</li>
            ))}
            {!activity.length && <li className="muted">Hələ fəaliyyət yoxdur</li>}
          </ul>
        </section>
      </div>
    </div>
  );
}

function SubtaskProgress({ projects, tasks, dispatch, onOpenTask }) {
  const [openId, setOpenId] = useState(null);
  const withSubs = tasks.filter((t) => t.subtasks.length);
  const pct = (d, n) => (n ? Math.round((d / n) * 100) : 0);
  const count = (list) => list.reduce((a, t) => [a[0] + t.subtasks.filter((s) => s.done).length, a[1] + t.subtasks.length], [0, 0]);
  const [doneAll, totalAll] = count(withSubs);
  const rows = [...withSubs].sort((a, b) =>
    (a.status === 'done') - (b.status === 'done') ||
    pct(...count([a])) - pct(...count([b])) ||
    PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);
  const pname = (id) => projects.find((p) => p.id === id);
  return (
    <section className="panel sub-progress">
      <div className="panel-head">
        <h3>☑ Mikro task progresi</h3>
        <span className="muted">{doneAll}/{totalAll} · <b>{pct(doneAll, totalAll)}%</b></span>
      </div>
      {!totalAll ? <div className="muted">Hələ mikro task yoxdur. Task açıb "Mikro tasklar" bölməsindən əlavə et.</div> : (
        <>
          <div className="sp-projects">
            {projects.map((p) => {
              const [d, n] = count(withSubs.filter((t) => t.projectId === p.id));
              if (!n) return null;
              return (
                <div key={p.id} className="sp-proj">
                  <span><span className="pkey">{p.key}</span> {p.name}</span>
                  <div className="bar sp"><div style={{ width: `${pct(d, n)}%` }} /></div>
                  <span className="muted">{d}/{n} · {pct(d, n)}%</span>
                </div>
              );
            })}
          </div>
          <ul className="sp-tasks">
            {rows.map((t) => {
              const [d, n] = count([t]);
              const expanded = openId === t.id;
              return (
                <li key={t.id} className={pct(d, n) === 100 ? 'complete' : ''}>
                  <div className="sp-row">
                    <button className="x" onClick={() => setOpenId(expanded ? null : t.id)} title="Mikro taskları göstər">{expanded ? '▾' : '▸'}</button>
                    <span className={`prio ${t.priority}`}>{PRIORITY_LABEL[t.priority]}</span>
                    <a className="grow" onClick={() => onOpenTask(t)}><span className="pkey">{t.code}</span> {t.title} <span className="muted">· {pname(t.projectId)?.name}</span></a>
                    <span className="muted">{STATUS_LABEL[t.status]}</span>
                    <div className="bar inline"><div style={{ width: `${pct(d, n)}%` }} /></div>
                    <b className="sp-pct">{pct(d, n)}%</b>
                    <span className="muted">{d}/{n}</span>
                  </div>
                  {expanded && (
                    <ul className="subs sp-subs">
                      {t.subtasks.map((s) => (
                        <li key={s.id} className={s.done ? 'done' : ''}>
                          <input type="checkbox" checked={s.done} onChange={() => dispatch({ type: 'sub/toggle', taskId: t.id, id: s.id })} />
                          <span className={`prio ${s.priority || 'medium'}`}>{PRIORITY_LABEL[s.priority || 'medium']}</span>
                          <span className="grow">{s.title}</span>
                          {s.dueDate && <span className={`due ${!s.done && s.dueDate < today() ? 'late' : ''}`}>📅 {fmtDate(s.dueDate)}</span>}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
