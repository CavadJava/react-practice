import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reducer, normalize, scopeToWorkspace, totalHours, isOverdue, fmtDate } from '../src/store.js';

const run = (st, ...acts) => acts.reduce(reducer, st);
const last = (arr) => arr[arr.length - 1];

function setup() {
  let s = normalize({});
  s = run(s, { type: 'project/add', name: 'Openbanking', key: 'test' });
  const p = last(s.projects);
  s = run(s, { type: 'task/add', projectId: p.id, title: 'Consent API', priority: 'high', dueDate: '2000-01-01' });
  return { s, p, t: last(s.tasks) };
}

test('workspace CRUD', () => {
  let s = normalize({});
  assert.equal(s.workspaces.length, 1);
  assert.equal(s.activeWorkspaceId, s.workspaces[0].id);
  const ws1 = s.workspaces[0].id;

  s = run(s, { type: 'workspace/add', name: 'Şirkət' });
  assert.equal(s.workspaces.length, 2);
  const ws2 = s.activeWorkspaceId;
  assert.notEqual(ws2, ws1);

  s = run(s, { type: 'workspace/rename', id: ws2, name: 'Bank' });
  assert.equal(s.workspaces.find((w) => w.id === ws2).name, 'Bank');

  s = run(s, { type: 'project/add', name: 'P2', key: 'PP' });
  assert.equal(last(s.projects).workspaceId, ws2);
  s = run(s, { type: 'task/add', projectId: last(s.projects).id, title: 'x' });

  // isolation
  assert.equal(scopeToWorkspace(s).projects.length, 1);
  s = run(s, { type: 'workspace/select', id: ws1 });
  assert.equal(scopeToWorkspace(s).projects.length, 0);
  assert.equal(scopeToWorkspace(s).tasks.length, 0);

  // delete cascades
  s = run(s, { type: 'workspace/delete', id: ws2 });
  assert.equal(s.workspaces.length, 1);
  assert.equal(s.projects.length, 0);
  assert.equal(s.tasks.length, 0);
  assert.equal(s.activity.length, 0);

  // last workspace can't be deleted
  s = run(s, { type: 'workspace/delete', id: ws1 });
  assert.equal(s.workspaces.length, 1);
});

test('deleting active workspace switches to another', () => {
  let s = run(normalize({}), { type: 'workspace/add', name: 'B' });
  const b = s.activeWorkspaceId;
  s = run(s, { type: 'workspace/delete', id: b });
  assert.ok(s.workspaces.some((w) => w.id === s.activeWorkspaceId));
});

test('project CRUD + key rename updates task codes', () => {
  let { s, p } = setup();
  assert.equal(p.key, 'TEST');
  assert.equal(last(s.tasks).code, 'TEST-1');
  s = run(s, { type: 'task/add', projectId: p.id, title: 'second' });
  assert.equal(last(s.tasks).code, 'TEST-2');

  s = run(s, { type: 'project/update', id: p.id, patch: { name: 'OB', key: 'ob', description: 'desc' } });
  const up = s.projects.find((x) => x.id === p.id);
  assert.deepEqual([up.name, up.key, up.description], ['OB', 'OB', 'desc']);
  assert.deepEqual(s.tasks.map((t) => t.code), ['OB-1', 'OB-2']);

  // numbering continues after rename
  s = run(s, { type: 'task/add', projectId: p.id, title: 'third' });
  assert.equal(last(s.tasks).code, 'OB-3');

  // same key → codes untouched
  s = run(s, { type: 'project/update', id: p.id, patch: { name: 'OB2' } });
  assert.deepEqual(s.tasks.map((t) => t.code), ['OB-1', 'OB-2', 'OB-3']);

  s = run(s, { type: 'project/delete', id: p.id });
  assert.equal(s.projects.length, 0);
  assert.equal(s.tasks.length, 0);
  assert.equal(s.activity.length, 0);
});

test('task CRUD + status history', () => {
  let { s, t } = setup();
  assert.equal(t.status, 'todo');
  assert.equal(t.priority, 'high');
  assert.ok(isOverdue(t));

  s = run(s, { type: 'task/update', id: t.id, patch: { title: 'New', description: 'd', estimate: 5, dueDate: '2999-01-01' } });
  let u = s.tasks[0];
  assert.deepEqual([u.title, u.description, u.estimate], ['New', 'd', 5]);
  assert.ok(!isOverdue(u));

  const before = s.activity.length;
  s = run(s, { type: 'task/update', id: t.id, patch: { status: 'done' } });
  u = s.tasks[0];
  assert.ok(u.doneAt);
  assert.equal(s.activity.length, before + 1);
  assert.match(s.activity[0].text, /To Do → Done/);

  s = run(s, { type: 'task/update', id: t.id, patch: { status: 'in_progress' } });
  assert.equal(s.tasks[0].doneAt, null);

  s = run(s, { type: 'task/delete', id: t.id });
  assert.equal(s.tasks.length, 0);
  assert.match(s.activity[0].text, /silindi/);
});

test('subtask CRUD', () => {
  let { s, t } = setup();
  s = run(s, { type: 'sub/add', taskId: t.id, title: 'SQL', dueDate: '2026-12-01' });
  let sub = s.tasks[0].subtasks[0];
  assert.equal(sub.title, 'SQL');

  s = run(s, { type: 'sub/update', taskId: t.id, id: sub.id, patch: { title: 'SQL v2', dueDate: '2026-12-05' } });
  sub = s.tasks[0].subtasks[0];
  assert.deepEqual([sub.title, sub.dueDate], ['SQL v2', '2026-12-05']);

  s = run(s, { type: 'sub/toggle', taskId: t.id, id: sub.id });
  assert.ok(s.tasks[0].subtasks[0].done && s.tasks[0].subtasks[0].doneAt);
  s = run(s, { type: 'sub/toggle', taskId: t.id, id: sub.id });
  assert.ok(!s.tasks[0].subtasks[0].done && !s.tasks[0].subtasks[0].doneAt);

  s = run(s, { type: 'sub/delete', taskId: t.id, id: sub.id });
  assert.equal(s.tasks[0].subtasks.length, 0);
});

test('worklog CRUD + totals + sort', () => {
  let { s, t } = setup();
  s = run(s,
    { type: 'log/add', taskId: t.id, hours: '1.5', note: 'a', date: '2026-11-20' },
    { type: 'log/add', taskId: t.id, hours: 2, note: 'b', date: '2026-11-25' });
  assert.equal(totalHours(s.tasks[0]), 3.5);

  const a = s.tasks[0].worklogs.find((w) => w.note === 'a');
  s = run(s, { type: 'log/update', taskId: t.id, id: a.id, patch: { hours: '4', note: 'a2', date: '2026-11-30' } });
  const logs = s.tasks[0].worklogs;
  assert.equal(logs[0].note, 'a2'); // newest date first
  assert.equal(typeof logs[0].hours, 'number');
  assert.equal(totalHours(s.tasks[0]), 6);

  s = run(s, { type: 'log/delete', taskId: t.id, id: a.id });
  assert.equal(totalHours(s.tasks[0]), 2);
});

test('import / migration of old data without workspaces', () => {
  const old = { projects: [{ id: 'p1', key: 'A', name: 'A', seq: 0, createdAt: '' }], tasks: [], activity: [] };
  const s = reducer(normalize({}), { type: 'import', data: old });
  assert.equal(s.workspaces.length, 1);
  assert.equal(s.projects[0].workspaceId, s.workspaces[0].id);
  assert.equal(scopeToWorkspace(s).projects.length, 1);
});

test('fmtDate', () => {
  assert.equal(fmtDate('2026-11-26'), '26.11.2026');
  assert.equal(fmtDate(''), '—');
});

import { computeAlerts } from '../src/store.js';

test('alerts: levels, subtasks, priority order, done excluded', () => {
  let s = normalize({});
  s = run(s, { type: 'project/add', name: 'P', key: 'p' });
  const pid = last(s.projects).id;
  const ref = '2026-11-26';
  s = run(s,
    { type: 'task/add', projectId: pid, title: 'late-low', priority: 'low', dueDate: '2026-11-20' },
    { type: 'task/add', projectId: pid, title: 'late-crit', priority: 'critical', dueDate: '2026-11-25' },
    { type: 'task/add', projectId: pid, title: 'today', priority: 'medium', dueDate: ref },
    { type: 'task/add', projectId: pid, title: 'soon', priority: 'high', dueDate: '2026-11-29' },
    { type: 'task/add', projectId: pid, title: 'far', priority: 'high', dueDate: '2026-12-30' },
    { type: 'task/add', projectId: pid, title: 'done-late', priority: 'high', dueDate: '2026-11-01' });
  const doneT = last(s.tasks);
  s = run(s, { type: 'task/update', id: doneT.id, patch: { status: 'done' } });
  const far = s.tasks.find((t) => t.title === 'far');
  s = run(s,
    { type: 'sub/add', taskId: far.id, title: 'sub-late-high', dueDate: '2026-11-24', priority: 'high' },
    { type: 'sub/add', taskId: far.id, title: 'sub-done', dueDate: '2026-11-24', priority: 'critical' });
  const subDone = s.tasks.find((t) => t.id === far.id).subtasks[1];
  s = run(s, { type: 'sub/toggle', taskId: far.id, id: subDone.id });

  const a = computeAlerts(s, ref);
  assert.deepEqual(a.map((x) => x.title), ['late-crit', 'sub-late-high', 'late-low', 'today', 'soon']);
  assert.deepEqual(a.map((x) => x.level), ['overdue', 'overdue', 'overdue', 'today', 'soon']);
  assert.equal(a[1].kind, 'sub');
  assert.equal(a[1].task.id, far.id);
});

test('subtask priority add/update + migration default', () => {
  let { s, t } = setup();
  s = run(s, { type: 'sub/add', taskId: t.id, title: 'x', priority: 'critical' });
  const sub = s.tasks[0].subtasks[0];
  assert.equal(sub.priority, 'critical');
  s = run(s, { type: 'sub/update', taskId: t.id, id: sub.id, patch: { priority: 'low' } });
  assert.equal(s.tasks[0].subtasks[0].priority, 'low');
  const old = normalize({ tasks: [{ id: 't', projectId: 'p', subtasks: [{ id: 's', title: 'o', done: false }], worklogs: [] }] });
  assert.equal(old.tasks[0].subtasks[0].priority, 'medium');
});

import { focusProject, nextSteps } from '../src/store.js';

test('focus project: set, switch, clear, cleared on project delete', () => {
  let { s, p } = setup();
  assert.equal(focusProject(s), null);
  s = run(s, { type: 'workspace/focus', projectId: p.id });
  assert.equal(focusProject(s).id, p.id);
  s = run(s, { type: 'workspace/focus', projectId: null });
  assert.equal(focusProject(s), null);
  s = run(s, { type: 'workspace/focus', projectId: p.id }, { type: 'project/delete', id: p.id });
  assert.equal(focusProject(s), null);
  assert.equal(s.workspaces[0].focusProjectId, null);
});

test('focus is per workspace', () => {
  let { s, p } = setup();
  s = run(s, { type: 'workspace/focus', projectId: p.id }, { type: 'workspace/add', name: 'B' });
  assert.equal(focusProject(s), null);
});

test('nextSteps: priority, then in-progress first, open subs sorted', () => {
  let s = run(normalize({}), { type: 'project/add', name: 'P', key: 'p' });
  const pid = last(s.projects).id;
  s = run(s,
    { type: 'task/add', projectId: pid, title: 'low', priority: 'low' },
    { type: 'task/add', projectId: pid, title: 'high-todo', priority: 'high' },
    { type: 'task/add', projectId: pid, title: 'high-wip', priority: 'high' },
    { type: 'task/add', projectId: pid, title: 'crit-done', priority: 'critical' });
  const wip = s.tasks.find((t) => t.title === 'high-wip');
  const cd = s.tasks.find((t) => t.title === 'crit-done');
  s = run(s,
    { type: 'task/update', id: wip.id, patch: { status: 'in_progress' } },
    { type: 'task/update', id: cd.id, patch: { status: 'done' } },
    { type: 'sub/add', taskId: wip.id, title: 'm-low', priority: 'low' },
    { type: 'sub/add', taskId: wip.id, title: 'm-crit', priority: 'critical' });
  const steps = nextSteps(s, pid);
  assert.deepEqual(steps.map((x) => x.task.title), ['high-wip', 'high-todo', 'low']);
  assert.deepEqual(steps[0].subs.map((x) => x.title), ['m-crit', 'm-low']);
});

test('env: default dev, add prod, change logged, migration', () => {
  let { s, p, t } = setup();
  assert.equal(t.env, 'dev');
  s = run(s, { type: 'task/add', projectId: p.id, title: 'prod one', env: 'prod' });
  assert.equal(last(s.tasks).env, 'prod');
  s = run(s, { type: 'task/update', id: t.id, patch: { env: 'prod' } });
  assert.match(s.activity[0].text, /DEV → PROD/);
  const old = normalize({ tasks: [{ id: 'x', projectId: 'p', subtasks: [], worklogs: [] }] });
  assert.equal(old.tasks[0].env, 'dev');
});

test('pause by higher-priority task, auto-resume when it is done', () => {
  let s = reducer(normalize({}), { type: 'project/add', name: 'P', key: 'P' });
  const pid = s.projects[0].id;
  s = reducer(s, { type: 'task/add', projectId: pid, title: 'low work', priority: 'low' });
  s = reducer(s, { type: 'task/add', projectId: pid, title: 'incident', priority: 'critical' });
  const [t1, t2] = s.tasks;
  s = reducer(s, { type: 'task/update', id: t1.id, patch: { status: 'in_progress' } });
  s = reducer(s, { type: 'task/pause', id: t1.id, byId: t2.id, reason: 'prod down' });
  let a = s.tasks.find((t) => t.id === t1.id);
  assert.equal(a.pausedBy, t2.id);
  assert.equal(s.tasks.find((t) => t.id === t2.id).status, 'in_progress');
  assert.equal(a.status, 'paused');
  assert.ok(s.activity.some((x) => x.taskId === t1.id && x.text.includes('→ Pauza') && x.text.includes('prod down')));
  s = reducer(s, { type: 'task/update', id: t2.id, patch: { status: 'done' } });
  a = s.tasks.find((t) => t.id === t1.id);
  assert.equal(a.status, 'in_progress');
  assert.equal(a.pausedBy, null);
  assert.ok(s.activity.some((x) => x.taskId === t1.id && x.text.includes('davam') && x.text.includes(`${t2.code} bitdi`)));
});

test('paused status requires a blocker; new blocker task can be created inline', () => {
  let s = reducer(normalize({}), { type: 'project/add', name: 'P', key: 'P' });
  const pid = s.projects[0].id;
  s = reducer(s, { type: 'task/add', projectId: pid, title: 'feature' });
  const t1 = s.tasks[0];
  s = reducer(s, { type: 'task/update', id: t1.id, patch: { status: 'paused' } });
  assert.equal(s.tasks[0].status, 'todo');
  s = reducer(s, { type: 'task/pause', id: t1.id, newTitle: 'Hotfix 500', reason: 'incident' });
  const hot = s.tasks.find((t) => t.title === 'Hotfix 500');
  assert.equal(hot.priority, 'critical');
  assert.equal(hot.status, 'in_progress');
  assert.equal(s.tasks.find((t) => t.id === t1.id).status, 'paused');
  s = reducer(s, { type: 'task/update', id: hot.id, patch: { status: 'done' } });
  assert.equal(s.tasks.find((t) => t.id === t1.id).status, 'in_progress');
});

test('created date can be edited and is logged', () => {
  let s = reducer(normalize({}), { type: 'project/add', name: 'P', key: 'P' });
  s = reducer(s, { type: 'task/add', projectId: s.projects[0].id, title: 'x' });
  const id = s.tasks[0].id;
  const iso = new Date(2026, 10, 30, 13, 4).toISOString();
  s = reducer(s, { type: 'task/update', id, patch: { createdAt: iso } });
  assert.equal(s.tasks[0].createdAt, iso);
  assert.ok(s.activity[0].text.includes('yaradılma tarixi dəyişdi') && s.activity[0].text.includes('30.11.2026 13:04'));
});

test('changing created date moves the "yaradıldı" history entry and start date', () => {
  let s = reducer(normalize({}), { type: 'project/add', name: 'P', key: 'P' });
  s = reducer(s, { type: 'task/add', projectId: s.projects[0].id, title: 'x' });
  const t = s.tasks[0];
  const iso = new Date(2026, 10, 20, 13, 7).toISOString();
  s = reducer(s, { type: 'task/update', id: t.id, patch: { createdAt: iso } });
  const created = s.activity.find((x) => x.taskId === t.id && x.text.includes('yaradıldı'));
  assert.equal(created.at, iso);
  assert.equal(s.tasks[0].startDate, '2026-11-20');
  assert.ok(s.activity[0].text.includes('yaradılma tarixi dəyişdi'));
});

test('task can be created with a custom created date; history uses it', () => {
  let s = reducer(normalize({}), { type: 'project/add', name: 'P', key: 'P' });
  const iso = new Date(2026, 10, 20, 9, 30).toISOString();
  s = reducer(s, { type: 'task/add', projectId: s.projects[0].id, title: 'old one', createdAt: iso });
  const t = s.tasks[0];
  assert.equal(t.createdAt, iso);
  assert.equal(t.startDate, '2026-11-20');
  const h = s.activity.find((x) => x.taskId === t.id);
  assert.equal(h.at, iso);
});

test('default deadline = created + 3 weeks; pause shifts deadline on resume', () => {
  let s = reducer(normalize({}), { type: 'project/add', name: 'P', key: 'P' });
  const pid = s.projects[0].id;
  s = reducer(s, { type: 'task/add', projectId: pid, title: 'a', createdAt: new Date(2026, 10, 20, 13, 12).toISOString() });
  assert.equal(s.tasks[0].dueDate, '2026-12-11');
  s = reducer(s, { type: 'task/add', projectId: pid, title: 'blocker', priority: 'critical', dueDate: '' });
  const [a, b] = s.tasks;
  s = reducer(s, { type: 'task/pause', id: a.id, byId: b.id, reason: 'x' });
  // pretend it was paused 5 days ago
  const fiveAgo = new Date(); fiveAgo.setDate(fiveAgo.getDate() - 5);
  s = { ...s, tasks: s.tasks.map((t) => (t.id === a.id ? { ...t, pausedAt: fiveAgo.toISOString() } : t)) };
  s = reducer(s, { type: 'task/update', id: b.id, patch: { status: 'done' } });
  const a2 = s.tasks.find((t) => t.id === a.id);
  assert.equal(a2.status, 'in_progress');
  assert.equal(a2.dueDate, '2026-12-16');
  assert.ok(s.activity.some((x) => x.taskId === a.id && x.text.includes('+5 gün gecikmə')));
});

test('micro tasks move on the board and drive the parent', () => {
  let s = reducer(normalize({}), { type: 'project/add', name: 'P', key: 'P' });
  s = reducer(s, { type: 'task/add', projectId: s.projects[0].id, title: 'parent' });
  const t = s.tasks[0];
  s = reducer(s, { type: 'sub/add', taskId: t.id, title: 'a' });
  s = reducer(s, { type: 'sub/add', taskId: t.id, title: 'b' });
  const [a, b] = s.tasks[0].subtasks;
  assert.equal(a.status, 'todo');
  s = reducer(s, { type: 'sub/move', taskId: t.id, id: a.id, status: 'in_progress' });
  assert.equal(s.tasks[0].status, 'in_progress');           // parent started
  assert.ok(s.activity.some((x) => x.text.includes('avtomatik — mikro task başladı')));
  s = reducer(s, { type: 'sub/move', taskId: t.id, id: a.id, status: 'done' });
  s = reducer(s, { type: 'sub/toggle', taskId: t.id, id: b.id });
  assert.equal(s.tasks[0].subtasks[1].status, 'done');
  assert.equal(s.tasks[0].status, 'review');                // all micro tasks done
  // paused parent freezes micro tasks
  s = reducer(s, { type: 'task/add', projectId: s.projects[0].id, title: 'blocker' });
  s = reducer(s, { type: 'task/pause', id: t.id, byId: s.tasks[1].id });
  const before = s.tasks[0].subtasks[0].status;
  s = reducer(s, { type: 'sub/move', taskId: t.id, id: a.id, status: 'todo' });
  assert.equal(s.tasks[0].subtasks[0].status, before);
});

test('task moves to another project with its micro tasks and history', () => {
  let s = reducer(normalize({}), { type: 'project/add', name: 'A', key: 'A' });
  s = reducer(s, { type: 'project/add', name: 'B', key: 'B' });
  const [pa, pb] = s.projects;
  s = reducer(s, { type: 'task/add', projectId: pa.id, title: 'Mut Senedi' });
  const t = s.tasks[0];
  s = reducer(s, { type: 'sub/add', taskId: t.id, title: 's1' });
  s = reducer(s, { type: 'sub/add', taskId: t.id, title: 's2' });
  s = reducer(s, { type: 'task/move', id: t.id, projectId: pb.id });
  const m = s.tasks[0];
  assert.equal(m.projectId, pb.id);
  assert.equal(m.code, 'B-1');
  assert.equal(m.subtasks.length, 2);
  assert.equal(s.projects.find((p) => p.id === pb.id).seq, 1);
  assert.ok(s.activity.filter((x) => x.taskId === t.id).every((x) => x.projectId === pb.id));
  assert.ok(s.activity.some((x) => x.text.includes('A-1 → B-1')));
});
