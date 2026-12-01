import { useEffect, useReducer, useRef, useState } from 'react';
import { createSync } from './sync.js';

const KEY = 'jira-site-data-v2';

export const uid = () => Math.random().toString(36).slice(2, 10);
export const now = () => new Date().toISOString();
export const today = () => new Date().toISOString().slice(0, 10);

export const STATUSES = ['todo', 'in_progress', 'paused', 'review', 'done'];
export const STATUS_LABEL = { todo: 'To Do', in_progress: 'In Progress', paused: '⏸ Pauza', review: 'Review', done: 'Done' };
export const PRIORITIES = ['low', 'medium', 'high', 'critical'];
export const ENVS = ['dev', 'prod'];
export const ENV_LABEL = { dev: 'DEV', prod: 'PROD' };

const empty = { workspaces: [], activeWorkspaceId: null, projects: [], tasks: [], activity: [] };

// ensure at least one workspace and that every project belongs to one
export function normalize(data) {
  const st = { ...empty, ...data };
  if (!st.workspaces.length) {
    st.workspaces = [{ id: uid(), name: 'Mənim iş yerim', createdAt: now() }];
  }
  const ws0 = st.workspaces[0].id;
  st.projects = st.projects.map((p) => (p.workspaceId ? p : { ...p, workspaceId: ws0 }));
  if (!st.workspaces.some((w) => w.id === st.activeWorkspaceId)) st.activeWorkspaceId = ws0;
  // older data: subtasks had no priority, tasks had no env
  st.tasks = st.tasks.map((t) => {
    let x = t.env ? t : { ...t, env: 'dev' };
    if (!x.subtasks.every((s) => s.priority && s.status)) {
      x = { ...x, subtasks: x.subtasks.map((s) => ({ priority: 'medium', ...s, status: s.done ? 'done' : (s.status && s.status !== 'done' ? s.status : 'todo') })) };
    }
    return x;
  });
  return st;
}

function load() {
  try {
    return normalize(JSON.parse(localStorage.getItem(KEY)) || {});
  } catch {
    return normalize({});
  }
}

function log(state, entry) {
  return [{ id: uid(), at: now(), ...entry }, ...state.activity].slice(0, 1000);
}

function mapTask(state, taskId, fn) {
  return state.tasks.map((t) => (t.id === taskId ? { ...fn(t), updatedAt: now() } : t));
}

function pauseDuration(fromIso) {
  const m = Math.max(0, Math.round((Date.now() - new Date(fromIso).getTime()) / 60000));
  if (m < 60) return `${m} dəq`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h} saat ${m % 60} dəq` : `${Math.floor(h / 24)} gün ${h % 24} saat`;
}

export const DEFAULT_DEADLINE_DAYS = 21; // 3 weeks

export function addDays(day, n) {
  const [y, m, d] = day.split('-').map(Number);
  return fmtLocalDay(new Date(y, m - 1, d + n).toISOString());
}

// calendar days a task spent paused (same day = 0)
export function pausedDays(pausedAt, ref = new Date()) {
  if (!pausedAt) return 0;
  const a = new Date(pausedAt); a.setHours(0, 0, 0, 0);
  const b = new Date(ref); b.setHours(0, 0, 0, 0);
  return Math.max(0, Math.round((b - a) / 86400000));
}

// when a task leaves pause its deadline moves by the paused days
function deadlineShift(t) {
  const days = pausedDays(t.pausedAt);
  if (!t.dueDate || !days) return { patch: {}, note: '' };
  const due = addDays(t.dueDate, days);
  return {
    patch: { dueDate: due },
    note: ` · deadline ${fmtDate(t.dueDate)} → ${fmtDate(due)} (+${days} gün gecikmə)`,
  };
}

function resumeOne(state, t, why) {
  const by = state.tasks.find((x) => x.id === t.pausedBy);
  const shift = deadlineShift(t);
  const next = {
    ...state,
    tasks: state.tasks.map((x) => (x.id === t.id
      ? { ...x, ...shift.patch, status: 'in_progress', doneAt: null, pausedBy: null, pauseReason: '', pausedAt: null, updatedAt: now() }
      : x)),
  };
  return { ...next, activity: log(next, { projectId: t.projectId, taskId: t.id,
    text: `▶ ${t.code} davam etdirilir → In Progress — səbəb: ${why}${by && !why.startsWith(by.code) ? ` (pauza: ${by.code})` : ''} · pauza müddəti ${pauseDuration(t.pausedAt)}${shift.note}` }) };
}

// tasks paused because of `blocker` go back to in_progress
function resumeBlocked(state, blocker, why) {
  return state.tasks
    .filter((x) => x.pausedBy === blocker.id)
    .reduce((s, x) => resumeOne(s, s.tasks.find((y) => y.id === x.id), why), state);
}

function fmtLocalDay(iso) {
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export const isPaused =(t) => !!t.pausedBy;

export const SUB_STATUSES = ['todo', 'in_progress', 'review', 'done'];
export const subStatusOf = (s) => (s.done ? 'done' : s.status && s.status !== 'done' ? s.status : 'todo');

// parent follows its micro tasks: a started micro task starts the parent,
// all micro tasks done moves an active parent to review
function syncParent(state, taskId) {
  const t = state.tasks.find((x) => x.id === taskId);
  if (!t || !t.subtasks.length) return state;
  const sts = t.subtasks.map(subStatusOf);
  let to = null;
  let why = '';
  if (t.status === 'todo' && sts.some((x) => x !== 'todo')) { to = 'in_progress'; why = 'mikro task başladı'; }
  if ((t.status === 'in_progress' || to === 'in_progress') && sts.every((x) => x === 'done')) { to = 'review'; why = 'bütün mikro tasklar bitdi'; }
  if (!to) return state;
  const next = { ...state, tasks: mapTask(state, t.id, (x) => ({ ...x, status: to })) };
  return { ...next, activity: log(next, { projectId: t.projectId, taskId: t.id, text: `${t.code}: ${STATUS_LABEL[t.status]} → ${STATUS_LABEL[to]} (avtomatik — ${why})` }) };
}

export function reducer(state, a) {
  switch (a.type) {
    case 'workspace/add': {
      const w = { id: uid(), name: a.name, createdAt: now() };
      return { ...state, workspaces: [...state.workspaces, w], activeWorkspaceId: w.id };
    }
    case 'workspace/focus': {
      const p = a.projectId && state.projects.find((x) => x.id === a.projectId);
      return {
        ...state,
        workspaces: state.workspaces.map((w) => (w.id === state.activeWorkspaceId ? { ...w, focusProjectId: a.projectId || null } : w)),
        activity: p ? log(state, { projectId: p.id, text: `🎯 Fokus layihə: ${p.name}` }) : state.activity,
      };
    }
    case 'workspace/select':
      return { ...state, activeWorkspaceId: a.id };
    case 'workspace/rename':
      return { ...state, workspaces: state.workspaces.map((w) => (w.id === a.id ? { ...w, name: a.name } : w)) };
    case 'workspace/delete': {
      if (state.workspaces.length <= 1) return state;
      const pids = new Set(state.projects.filter((p) => p.workspaceId === a.id).map((p) => p.id));
      const workspaces = state.workspaces.filter((w) => w.id !== a.id);
      return {
        ...state,
        workspaces,
        activeWorkspaceId: state.activeWorkspaceId === a.id ? workspaces[0].id : state.activeWorkspaceId,
        projects: state.projects.filter((p) => !pids.has(p.id)),
        tasks: state.tasks.filter((t) => !pids.has(t.projectId)),
        activity: state.activity.filter((x) => !pids.has(x.projectId)),
      };
    }
    case 'project/add': {
      const p = { id: uid(), workspaceId: state.activeWorkspaceId, key: a.key.toUpperCase(), name: a.name, description: a.description || '', createdAt: now(), seq: 0 };
      return { ...state, projects: [...state.projects, p], activity: log(state, { projectId: p.id, text: `Layihə yaradıldı: ${p.name}` }) };
    }
    case 'project/update': {
      const prev = state.projects.find((p) => p.id === a.id);
      const patch = { ...a.patch };
      if (patch.key) patch.key = patch.key.toUpperCase();
      const keyChanged = patch.key && patch.key !== prev.key;
      return {
        ...state,
        projects: state.projects.map((p) => (p.id === a.id ? { ...p, ...patch } : p)),
        tasks: keyChanged
          ? state.tasks.map((t) => (t.projectId === a.id ? { ...t, code: t.code.replace(prev.key + '-', patch.key + '-') } : t))
          : state.tasks,
        activity: log(state, { projectId: a.id, text: `Layihə yeniləndi: ${patch.name || prev.name}` }),
      };
    }
    case 'project/delete':
      return {
        ...state,
        workspaces: state.workspaces.map((w) => (w.focusProjectId === a.id ? { ...w, focusProjectId: null } : w)),
        projects: state.projects.filter((p) => p.id !== a.id),
        tasks: state.tasks.filter((t) => t.projectId !== a.id),
        activity: state.activity.filter((x) => x.projectId !== a.id),
      };
    case 'task/add': {
      const proj = state.projects.find((p) => p.id === a.projectId);
      const seq = proj.seq + 1;
      const t = {
        id: uid(),
        projectId: a.projectId,
        code: `${proj.key}-${seq}`,
        title: a.title,
        description: '',
        status: 'todo',
        priority: a.priority || 'medium',
        env: ENVS.includes(a.env) ? a.env : 'dev',
        startDate: a.startDate || (a.createdAt ? fmtLocalDay(a.createdAt) : today()),
        dueDate: a.dueDate ?? addDays(a.createdAt ? fmtLocalDay(a.createdAt) : today(), DEFAULT_DEADLINE_DAYS),
        estimate: 0,
        tags: [],
        subtasks: [],
        worklogs: [],
        createdAt: a.createdAt || now(),
        updatedAt: now(),
        doneAt: null,
      };
      return {
        ...state,
        projects: state.projects.map((p) => (p.id === proj.id ? { ...p, seq } : p)),
        tasks: [...state.tasks, t],
        activity: [{ id: uid(), at: t.createdAt, projectId: proj.id, taskId: t.id, text: `${t.code} yaradıldı: ${t.title}` }, ...state.activity]
          .sort((x, y) => (x.at < y.at ? 1 : x.at > y.at ? -1 : 0))
          .slice(0, 1000),
      };
    }
    case 'task/update': {
      const t = state.tasks.find((x) => x.id === a.id);
      const patch = { ...a.patch };
      if (patch.status === 'paused' && !t.pausedBy) delete patch.status; // needs a blocker → use task/pause
      let pauseNote = '';
      if (patch.status && patch.status !== 'paused' && t.pausedBy) {
        const shift = deadlineShift(t);
        if (!patch.dueDate) Object.assign(patch, shift.patch);
        pauseNote = shift.note;
        Object.assign(patch, { pausedBy: null, pauseReason: '', pausedAt: null });
      }
      let text = null;
      if (patch.status && patch.status !== t.status) {
        text = `${t.code}: ${STATUS_LABEL[t.status]} → ${STATUS_LABEL[patch.status]}${pauseNote}`;
        patch.doneAt = patch.status === 'done' ? now() : null;
      }
      if (patch.createdAt && patch.createdAt !== t.createdAt) {
        const cText = `${t.code}: yaradılma tarixi dəyişdi ${fmt(t.createdAt)} → ${fmt(patch.createdAt)}`;
        text = text ? `${text}; ${cText}` : cText;
      }
      if (patch.env && patch.env !== (t.env || 'dev')) {
        const envText = `${t.code}: ${ENV_LABEL[t.env || 'dev']} → ${ENV_LABEL[patch.env]}`;
        text = text ? `${text}; ${envText}` : envText;
      }
      let next = {
        ...state,
        tasks: mapTask(state, a.id, (x) => ({ ...x, ...patch })),
        activity: text ? log(state, { projectId: t.projectId, taskId: t.id, text }) : state.activity,
      };
      if (patch.createdAt && patch.createdAt !== t.createdAt) {
        // move the "yaradıldı" history entry to the new date, keep history sorted (newest first)
        const isCreated = (x) => x.taskId === t.id && x.text.startsWith(`${t.code} yaradıldı`);
        next = {
          ...next,
          activity: next.activity
            .map((x) => (isCreated(x) ? { ...x, at: patch.createdAt } : x))
            .sort((x, y) => (x.at < y.at ? 1 : x.at > y.at ? -1 : 0)),
        };
        // start date follows the created date if it was the default (same day)
        if (t.startDate === t.createdAt.slice(0, 10) || t.startDate === fmtLocalDay(t.createdAt)) {
          next = { ...next, tasks: next.tasks.map((x) => (x.id === t.id ? { ...x, startDate: fmtLocalDay(patch.createdAt) } : x)) };
        }
      }
      if (patch.status === 'done' && t.status !== 'done') next = resumeBlocked(next, t, `${t.code} bitdi`);
      return next;
    }
    case 'task/pause': {
      let base = state;
      const t = base.tasks.find((x) => x.id === a.id);
      if (!t) return state;
      let byId = a.byId;
      if (!byId && a.newTitle?.trim()) {
        const before = new Set(base.tasks.map((x) => x.id));
        base = reducer(base, { type: 'task/add', projectId: a.newProjectId || t.projectId, title: a.newTitle.trim(), priority: a.newPriority || 'critical', env: t.env });
        byId = base.tasks.find((x) => !before.has(x.id))?.id;
      }
      const by = base.tasks.find((x) => x.id === byId);
      if (!by || by.id === t.id) return state;
      const reason = (a.reason || '').trim();
      let next = {
        ...base,
        tasks: base.tasks.map((x) => {
          if (x.id === t.id) return { ...x, status: 'paused', pausedBy: by.id, pauseReason: reason, pausedAt: now(), updatedAt: now() };
          if (x.id === by.id && x.status === 'todo') return { ...x, status: 'in_progress', updatedAt: now() };
          return x;
        }),
      };
      next = { ...next, activity: log(next, { projectId: t.projectId, taskId: t.id,
        text: `⏸ ${t.code}: ${STATUS_LABEL[t.status]} → Pauza — səbəb: ${by.code} "${by.title}" (${PRIORITY_LABEL[by.priority]})${reason ? ' · ' + reason : ''}` }) };
      next = { ...next, activity: log(next, { projectId: by.projectId, taskId: by.id,
        text: `⚡ ${by.code} prioritet iş kimi təyin edildi — ${t.code} bunun üçün pauzaya alındı${reason ? ' · ' + reason : ''}` }) };
      return next;
    }
    case 'task/move': {
      // move a task (with its micro tasks, work logs and history) to another project
      const t = state.tasks.find((x) => x.id === a.id);
      const from = state.projects.find((p) => p.id === t?.projectId);
      const to = state.projects.find((p) => p.id === a.projectId);
      if (!t || !to || to.id === t.projectId) return state;
      const seq = to.seq + 1;
      const code = `${to.key}-${seq}`;
      const next = {
        ...state,
        projects: state.projects.map((p) => (p.id === to.id ? { ...p, seq } : p)),
        tasks: state.tasks.map((x) => (x.id === t.id ? { ...x, projectId: to.id, code, updatedAt: now() } : x)),
        activity: state.activity.map((x) => (x.taskId === t.id ? { ...x, projectId: to.id } : x)),
      };
      const text = `🔀 ${t.code} → ${code}: "${from?.name}" layihəsindən "${to.name}" layihəsinə köçürüldü (${t.subtasks.length} mikro task ilə)`;
      let out = { ...next, activity: log(next, { projectId: to.id, taskId: t.id, text }) };
      if (from) out = { ...out, activity: log(out, { projectId: from.id, text }) };
      return out;
    }
    case 'task/resume': {
      const t = state.tasks.find((x) => x.id === a.id);
      if (!t?.pausedBy) return state;
      return resumeOne(state, t, a.reason || 'əl ilə davam etdirildi');
    }
    case 'task/delete': {
      const t = state.tasks.find((x) => x.id === a.id);
      const next = {
        ...state,
        tasks: state.tasks.filter((x) => x.id !== a.id),
        activity: log(state, { projectId: t.projectId, text: `${t.code} silindi` }),
      };
      return resumeBlocked(next, t, `${t.code} silindi`);
    }
    case 'sub/add': {
      const t = state.tasks.find((x) => x.id === a.taskId);
      const s = { id: uid(), title: a.title, done: false, status: 'todo', dueDate: a.dueDate || '', priority: a.priority || 'medium', createdAt: now(), doneAt: null };
      return {
        ...state,
        tasks: mapTask(state, a.taskId, (x) => ({ ...x, subtasks: [...x.subtasks, s] })),
        activity: log(state, { projectId: t.projectId, taskId: t.id, text: `${t.code}: mikro task əlavə edildi — ${s.title}` }),
      };
    }
    case 'sub/toggle': {
      const t = state.tasks.find((x) => x.id === a.taskId);
      const sub = t.subtasks.find((x) => x.id === a.id);
      return reducer(state, { type: 'sub/move', taskId: a.taskId, id: a.id, status: sub.done ? 'todo' : 'done' });
    }
    case 'sub/move': {
      const t = state.tasks.find((x) => x.id === a.taskId);
      const sub = t?.subtasks.find((x) => x.id === a.id);
      if (!sub || !SUB_STATUSES.includes(a.status) || subStatusOf(sub) === a.status) return state;
      if (t.status === 'paused') return state; // parent paused → its micro tasks are frozen
      const done = a.status === 'done';
      let next = {
        ...state,
        tasks: mapTask(state, t.id, (x) => ({
          ...x,
          subtasks: x.subtasks.map((y) => (y.id === sub.id ? { ...y, status: a.status, done, doneAt: done ? now() : null } : y)),
        })),
      };
      const label = done ? 'tamamlandı ✓' : sub.done && a.status === 'todo' ? 'yenidən açıldı' : `${STATUS_LABEL[subStatusOf(sub)]} → ${STATUS_LABEL[a.status]}`;
      next = { ...next, activity: log(next, { projectId: t.projectId, taskId: t.id, text: `${t.code}: "${sub.title}" ${label}` }) };
      return syncParent(next, t.id);
    }
    case 'sub/update': {
      const t = state.tasks.find((x) => x.id === a.taskId);
      const sub = t?.subtasks.find((x) => x.id === a.id);
      const next = {
        ...state,
        tasks: mapTask(state, a.taskId, (x) => ({ ...x, subtasks: x.subtasks.map((y) => (y.id === a.id ? { ...y, ...a.patch } : y)) })),
      };
      const changes = [];
      if (sub && a.patch.title && a.patch.title !== sub.title) changes.push(`ad dəyişdi: "${sub.title}" → "${a.patch.title}"`);
      if (sub && a.patch.priority && a.patch.priority !== (sub.priority || 'medium')) changes.push(`prioritet ${PRIORITY_LABEL[sub.priority || 'medium']} → ${PRIORITY_LABEL[a.patch.priority]}`);
      if (sub && 'dueDate' in a.patch && a.patch.dueDate !== sub.dueDate) changes.push(`deadline ${fmtDate(sub.dueDate)} → ${fmtDate(a.patch.dueDate)}`);
      if (!changes.length) return next;
      const name = a.patch.title || sub.title;
      return { ...next, activity: log(next, { projectId: t.projectId, taskId: t.id, text: `${t.code}: "${name}" ${changes.join('; ')}` }) };
    }
    case 'sub/delete':
      return { ...state, tasks: mapTask(state, a.taskId, (x) => ({ ...x, subtasks: x.subtasks.filter((y) => y.id !== a.id) })) };
    case 'log/add': {
      const t = state.tasks.find((x) => x.id === a.taskId);
      const w = { id: uid(), date: a.date || today(), hours: Number(a.hours) || 0, note: a.note || '', createdAt: now() };
      return {
        ...state,
        tasks: mapTask(state, a.taskId, (x) => ({ ...x, worklogs: [w, ...x.worklogs] })),
        activity: log(state, { projectId: t.projectId, taskId: t.id, text: `${t.code}: ${w.hours}s iş qeyd edildi${w.note ? ' — ' + w.note : ''}` }),
      };
    }
    case 'log/update':
      return {
        ...state,
        tasks: mapTask(state, a.taskId, (x) => ({
          ...x,
          worklogs: x.worklogs
            .map((y) => (y.id === a.id ? { ...y, ...a.patch, hours: Number(a.patch.hours ?? y.hours) || 0 } : y))
            .sort((m, n) => n.date.localeCompare(m.date)),
        })),
      };
    case 'log/delete':
      return { ...state, tasks: mapTask(state, a.taskId, (x) => ({ ...x, worklogs: x.worklogs.filter((y) => y.id !== a.id) })) };
    case 'import':
      return normalize(a.data);
    default:
      return state;
  }
}

export function useStore() {
  const [state, dispatch] = useReducer(reducer, undefined, load);
  const [sync, setSync] = useState({ status: 'loading' });
  const syncRef = useRef(null);
  const fromServer = useRef(false);

  useEffect(() => {
    const s = createSync({
      onRemoteState: (data) => {
        fromServer.current = true; // don't echo server data back
        dispatch({ type: 'import', data });
      },
      onStatus: setSync,
    });
    syncRef.current = s;
    s.start(state);
    return () => s.stop();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state)); // offline cache
    } catch (e) {
      console.error('local cache failed', e);
    }
    if (fromServer.current) {
      fromServer.current = false;
      return;
    }
    syncRef.current?.push(state);
  }, [state]);

  return [state, dispatch, { ...sync, retry: () => syncRef.current?.retryNow() }];
}

// state limited to the active workspace (projects / tasks / activity)
export function scopeToWorkspace(state) {
  const projects = state.projects.filter((p) => p.workspaceId === state.activeWorkspaceId);
  const ids = new Set(projects.map((p) => p.id));
  return {
    ...state,
    projects,
    tasks: state.tasks.filter((t) => ids.has(t.projectId)),
    activity: state.activity.filter((x) => ids.has(x.projectId)),
  };
}

export const totalHours = (t) => t.worklogs.reduce((s, w) => s + w.hours, 0);
export const isOverdue = (t) => t.dueDate && t.status !== 'done' && t.dueDate < today();
const pad = (n) => String(n).padStart(2, '0');
export const fmt = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
export const PRIORITY_RANK = { critical: 0, high: 1, medium: 2, low: 3 };
export const PRIORITY_LABEL = { critical: 'Kritik', high: 'Yüksək', medium: 'Orta', low: 'Aşağı' };
export const ALERT_LEVEL = { overdue: 'Gecikib', today: 'Bu gün', soon: 'Yaxında' };
export const SOON_DAYS = 3;

const levelOf = (due, ref) => {
  if (!due) return null;
  if (due < ref) return 'overdue';
  if (due === ref) return 'today';
  if (due <= addDays(ref, SOON_DAYS)) return 'soon';
  return null;
};

/**
 * Deadline alerts for open tasks and open micro tasks.
 * Sorted: overdue → today → soon, then by priority, then by date.
 */
export function computeAlerts(state, ref = today()) {
  const out = [];
  for (const t of state.tasks) {
    if (t.status === 'done') continue;
    const lv = levelOf(t.dueDate, ref);
    if (lv) out.push({ id: t.id, kind: 'task', level: lv, priority: t.priority, due: t.dueDate, title: t.title, task: t });
    for (const s of t.subtasks) {
      if (s.done) continue;
      const sl = levelOf(s.dueDate, ref);
      if (sl) out.push({ id: s.id, kind: 'sub', level: sl, priority: s.priority || 'medium', due: s.dueDate, title: s.title, task: t });
    }
  }
  const lr = { overdue: 0, today: 1, soon: 2 };
  return out.sort(
    (a, b) => lr[a.level] - lr[b.level] || PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || a.due.localeCompare(b.due)
  );
}

export const fmtDate =(ymd) => (ymd ? ymd.split('-').reverse().join('.') : '—');

/** Focus project of the active workspace (or null if unset / deleted). */
export function focusProject(fullState) {
  const ws = fullState.workspaces.find((w) => w.id === fullState.activeWorkspaceId);
  return (ws?.focusProjectId && fullState.projects.find((p) => p.id === ws.focusProjectId)) || null;
}

/**
 * "Next steps" for a project: open tasks by priority, then status (in progress first),
 * then deadline; each with its open micro tasks ordered by priority and deadline.
 */
export function nextSteps(state, projectId, limit = 5) {
  const sr = { in_progress: 0, review: 1, todo: 2 };
  const due = (x) => x.dueDate || '9999';
  const byPrio = (a, b) => PRIORITY_RANK[a.priority || 'medium'] - PRIORITY_RANK[b.priority || 'medium'] || due(a).localeCompare(due(b));
  return state.tasks
    .filter((t) => t.projectId === projectId && t.status !== 'done')
    .sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || sr[a.status] - sr[b.status] || due(a).localeCompare(due(b)))
    .slice(0, limit)
    .map((t) => ({ task: t, subs: t.subtasks.filter((s) => !s.done).sort(byPrio) }));
}
