import { useEffect, useState } from 'react';
import { useStore, scopeToWorkspace, computeAlerts, focusProject, today, PRIORITY_LABEL } from './store.js';
import Sidebar from './components/Sidebar.jsx';
import Dashboard from './components/Dashboard.jsx';
import ProjectView from './components/ProjectView.jsx';
import TaskDetail, { SubDetail } from './components/TaskDetail.jsx';

export default function App() {
  const [fullState, dispatch, sync] = useStore();
  const state = scopeToWorkspace(fullState);
  const [projectId, setProjectId] = useState(null);
  const [taskId, setTaskId] = useState(null);
  const [pauseReq, setPauseReq] = useState(false);
  const [subId, setSubId] = useState(null);
  const openTask = (id, opts) => { setPauseReq(!!opts?.pause); setSubId(opts?.sub || null); setTaskId(id); };

  const project = state.projects.find((p) => p.id === projectId);
  const task = state.tasks.find((t) => t.id === taskId);
  const focus = focusProject(fullState);
  const alerts = computeAlerts(state);
  const urgent = alerts.filter((a) => a.level !== 'soon').length;

  // one browser notification per day per workspace (if permission granted)
  useEffect(() => {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted' || !urgent) return;
    const key = `jira-notified-${fullState.activeWorkspaceId}-${today()}`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, '1');
    } catch { /* ignore */ }
    const top = alerts.slice(0, 3).map((a) => `• [${PRIORITY_LABEL[a.priority]}] ${a.title}`).join('\n');
    new Notification(`My Jira: ${urgent} təcili iş`, { body: top });
  }, [urgent, fullState.activeWorkspaceId]); // eslint-disable-line react-hooks/exhaustive-deps

  const openProject = (id) => {
    setProjectId(id);
    setTaskId(null);
  };

  return (
    <div className="app">
      <Sidebar state={state} fullState={fullState} sync={sync} urgent={urgent} focusId={focus?.id} dispatch={dispatch} activeId={projectId} onSelect={openProject} />
      <main className="main">
        {project ? (
          <ProjectView state={state} project={project} isFocus={focus?.id === project.id} dispatch={dispatch} onOpenTask={openTask} onDeleted={() => openProject(null)} />
        ) : (
          <Dashboard state={state} focus={focus} dispatch={dispatch} onOpenTask={(t) => setTaskId(t.id)} onOpenProject={openProject} />
        )}
      </main>
      {task && subId && task.subtasks.some((x) => x.id === subId) ? (
        <SubDetail state={state} task={task} subId={subId} dispatch={dispatch}
          onOpenParent={() => setSubId(null)} onClose={() => { setSubId(null); setTaskId(null); }} />
      ) : task && <TaskDetail onOpenSub={(sid) => setSubId(sid)} key={task.id + pauseReq} autoPause={pauseReq} state={state} task={task} dispatch={dispatch} onClose={() => setTaskId(null)} />}
    </div>
  );
}
