package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strconv"
	"time"
)

type API struct{ db *sql.DB }

func (a *API) routes() *http.ServeMux {
	m := http.NewServeMux()
	m.HandleFunc("GET /api/health", a.health)
	m.HandleFunc("GET /api/state", a.getState)
	m.HandleFunc("PUT /api/state", a.putState)
	m.HandleFunc("GET /api/stats", a.stats)
	return m
}

// ---------- helpers ----------

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	json.NewEncoder(w).Encode(v)
}

func fail(w http.ResponseWriter, code int, msg string) {
	writeJSON(w, code, map[string]string{"error": msg})
}

func nowISO() string { return time.Now().UTC().Format(time.RFC3339Nano) }

func (a *API) meta(q interface {
	QueryRow(string, ...any) *sql.Row
}) (version int64, updatedAt string) {
	var v string
	if q.QueryRow(`SELECT v FROM meta WHERE k='version'`).Scan(&v) == nil {
		version, _ = strconv.ParseInt(v, 10, 64)
	}
	q.QueryRow(`SELECT v FROM meta WHERE k='updated_at'`).Scan(&updatedAt)
	return
}

// ---------- handlers ----------

func (a *API) health(w http.ResponseWriter, r *http.Request) {
	if err := a.db.Ping(); err != nil {
		fail(w, 503, "db unavailable")
		return
	}
	v, at := a.meta(a.db)
	writeJSON(w, 200, map[string]any{"status": "ok", "db": "sqlite", "version": v, "updatedAt": at})
}

func (a *API) getState(w http.ResponseWriter, r *http.Request) {
	s, err := a.loadState()
	if err != nil {
		log.Println("load:", err)
		fail(w, 500, "load failed")
		return
	}
	v, at := a.meta(a.db)
	if len(s.Workspaces) == 0 {
		writeJSON(w, 200, StateEnvelope{Version: v, UpdatedAt: at, State: nil})
		return
	}
	writeJSON(w, 200, StateEnvelope{Version: v, UpdatedAt: at, State: s})
}

// putState replaces the whole dataset in one transaction.
// Optimistic concurrency: client sends ?base=<version it last saw>; mismatch → 409.
func (a *API) putState(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 20<<20)
	var s State
	if err := json.NewDecoder(r.Body).Decode(&s); err != nil {
		fail(w, 400, "invalid json: "+err.Error())
		return
	}
	if len(s.Workspaces) == 0 {
		fail(w, 400, "at least one workspace is required")
		return
	}

	tx, err := a.db.Begin()
	if err != nil {
		fail(w, 500, err.Error())
		return
	}
	defer tx.Rollback()

	cur, _ := a.meta(tx)
	if b := r.URL.Query().Get("base"); b != "" {
		if base, _ := strconv.ParseInt(b, 10, 64); base != cur {
			v, at := a.meta(tx)
			fail409 := map[string]any{"error": "conflict", "version": v, "updatedAt": at}
			writeJSON(w, 409, fail409)
			return
		}
	}

	if err := saveState(tx, &s); err != nil {
		log.Println("save:", err)
		fail(w, 400, "save failed: "+err.Error())
		return
	}
	next, at := cur+1, nowISO()
	if _, err := tx.Exec(`INSERT INTO meta(k,v) VALUES('version',?),('updated_at',?)
		ON CONFLICT(k) DO UPDATE SET v=excluded.v`, strconv.FormatInt(next, 10), at); err != nil {
		fail(w, 500, err.Error())
		return
	}
	if err := tx.Commit(); err != nil {
		fail(w, 500, err.Error())
		return
	}
	writeJSON(w, 200, map[string]any{"version": next, "updatedAt": at})
}

// stats: a few SQL aggregates, handy to verify the data really lives in the DB.
func (a *API) stats(w http.ResponseWriter, r *http.Request) {
	out := map[string]any{}
	for name, q := range map[string]string{
		"workspaces":   `SELECT COUNT(*) FROM workspaces`,
		"projects":     `SELECT COUNT(*) FROM projects`,
		"tasks":        `SELECT COUNT(*) FROM tasks`,
		"openTasks":    `SELECT COUNT(*) FROM tasks WHERE status <> 'done'`,
		"prodTasks":    `SELECT COUNT(*) FROM tasks WHERE env = 'prod'`,
		"subtasks":     `SELECT COUNT(*) FROM subtasks`,
		"worklogHours": `SELECT COALESCE(SUM(hours),0) FROM worklogs`,
	} {
		var v float64
		if err := a.db.QueryRow(q).Scan(&v); err != nil {
			fail(w, 500, err.Error())
			return
		}
		out[name] = v
	}
	writeJSON(w, 200, out)
}

// ---------- persistence ----------

func saveState(tx *sql.Tx, s *State) error {
	for _, t := range []string{"activity", "worklogs", "subtasks", "tasks", "projects", "workspaces"} {
		if _, err := tx.Exec("DELETE FROM " + t); err != nil {
			return err
		}
	}
	for i, ws := range s.Workspaces {
		if _, err := tx.Exec(`INSERT INTO workspaces(id,name,focus_project_id,created_at,pos) VALUES(?,?,?,?,?)`,
			ws.ID, ws.Name, ws.FocusProjectID, ws.CreatedAt, i); err != nil {
			return err
		}
	}
	for _, p := range s.Projects {
		if _, err := tx.Exec(`INSERT INTO projects(id,workspace_id,key,name,description,seq,created_at) VALUES(?,?,?,?,?,?,?)`,
			p.ID, p.WorkspaceID, p.Key, p.Name, p.Description, p.Seq, p.CreatedAt); err != nil {
			return errors.Join(errors.New("project "+p.Key), err)
		}
	}
	for _, t := range s.Tasks {
		env := t.Env
		if env == "" {
			env = "dev"
		}
		if _, err := tx.Exec(`INSERT INTO tasks(id,project_id,code,title,description,status,priority,env,start_date,due_date,estimate,created_at,updated_at,done_at,paused_by,pause_reason,paused_at)
			VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
			t.ID, t.ProjectID, t.Code, t.Title, t.Description, t.Status, t.Priority, env, t.StartDate, t.DueDate, t.Estimate, t.CreatedAt, t.UpdatedAt, t.DoneAt, t.PausedBy, t.PauseReason, t.PausedAt); err != nil {
			return errors.Join(errors.New("task "+t.Code), err)
		}
		for i, st := range t.Subtasks {
			prio := st.Priority
			if prio == "" {
				prio = "medium"
			}
			if _, err := tx.Exec(`INSERT INTO subtasks(id,task_id,title,done,status,priority,due_date,created_at,done_at,pos) VALUES(?,?,?,?,?,?,?,?,?,?)`,
				st.ID, t.ID, st.Title, st.Done, subStatus(st), prio, st.DueDate, st.CreatedAt, st.DoneAt, i); err != nil {
				return errors.Join(errors.New("subtask of "+t.Code), err)
			}
		}
		for _, wl := range t.Worklogs {
			if _, err := tx.Exec(`INSERT INTO worklogs(id,task_id,date,hours,note,created_at) VALUES(?,?,?,?,?,?)`,
				wl.ID, t.ID, wl.Date, wl.Hours, wl.Note, wl.CreatedAt); err != nil {
				return errors.Join(errors.New("worklog of "+t.Code), err)
			}
		}
	}
	for _, ac := range s.Activity {
		if _, err := tx.Exec(`INSERT INTO activity(id,project_id,task_id,text,at) VALUES(?,?,?,?,?)`,
			ac.ID, ac.ProjectID, ac.TaskID, ac.Text, ac.At); err != nil {
			return err
		}
	}
	if s.ActiveWorkspaceID != nil {
		if _, err := tx.Exec(`INSERT INTO meta(k,v) VALUES('active_workspace',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v`, *s.ActiveWorkspaceID); err != nil {
			return err
		}
	}
	return nil
}

func (a *API) loadState() (*State, error) {
	s := &State{Workspaces: []Workspace{}, Projects: []Project{}, Tasks: []Task{}, Activity: []Activity{}}

	rows, err := a.db.Query(`SELECT id,name,focus_project_id,created_at FROM workspaces ORDER BY pos`)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var x Workspace
		if err := rows.Scan(&x.ID, &x.Name, &x.FocusProjectID, &x.CreatedAt); err != nil {
			rows.Close()
			return nil, err
		}
		s.Workspaces = append(s.Workspaces, x)
	}
	rows.Close()

	var active string
	if a.db.QueryRow(`SELECT v FROM meta WHERE k='active_workspace'`).Scan(&active) == nil {
		s.ActiveWorkspaceID = &active
	}

	rows, err = a.db.Query(`SELECT id,workspace_id,key,name,description,seq,created_at FROM projects ORDER BY created_at`)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var p Project
		if err := rows.Scan(&p.ID, &p.WorkspaceID, &p.Key, &p.Name, &p.Description, &p.Seq, &p.CreatedAt); err != nil {
			rows.Close()
			return nil, err
		}
		s.Projects = append(s.Projects, p)
	}
	rows.Close()

	idx := map[string]int{}
	rows, err = a.db.Query(`SELECT id,project_id,code,title,description,status,priority,env,start_date,due_date,estimate,created_at,updated_at,done_at,paused_by,pause_reason,paused_at FROM tasks ORDER BY created_at`)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		t := Task{Subtasks: []Subtask{}, Worklogs: []Worklog{}}
		if err := rows.Scan(&t.ID, &t.ProjectID, &t.Code, &t.Title, &t.Description, &t.Status, &t.Priority, &t.Env, &t.StartDate, &t.DueDate, &t.Estimate, &t.CreatedAt, &t.UpdatedAt, &t.DoneAt, &t.PausedBy, &t.PauseReason, &t.PausedAt); err != nil {
			rows.Close()
			return nil, err
		}
		idx[t.ID] = len(s.Tasks)
		s.Tasks = append(s.Tasks, t)
	}
	rows.Close()

	rows, err = a.db.Query(`SELECT id,task_id,title,done,status,priority,due_date,created_at,done_at FROM subtasks ORDER BY task_id, pos`)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var st Subtask
		var tid string
		if err := rows.Scan(&st.ID, &tid, &st.Title, &st.Done, &st.Status, &st.Priority, &st.DueDate, &st.CreatedAt, &st.DoneAt); err != nil {
			rows.Close()
			return nil, err
		}
		if i, ok := idx[tid]; ok {
			s.Tasks[i].Subtasks = append(s.Tasks[i].Subtasks, st)
		}
	}
	rows.Close()

	rows, err = a.db.Query(`SELECT id,task_id,date,hours,note,created_at FROM worklogs ORDER BY date DESC, created_at DESC`)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var wl Worklog
		var tid string
		if err := rows.Scan(&wl.ID, &tid, &wl.Date, &wl.Hours, &wl.Note, &wl.CreatedAt); err != nil {
			rows.Close()
			return nil, err
		}
		if i, ok := idx[tid]; ok {
			s.Tasks[i].Worklogs = append(s.Tasks[i].Worklogs, wl)
		}
	}
	rows.Close()

	rows, err = a.db.Query(`SELECT id,project_id,task_id,text,at FROM activity ORDER BY at DESC LIMIT 1000`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var ac Activity
		if err := rows.Scan(&ac.ID, &ac.ProjectID, &ac.TaskID, &ac.Text, &ac.At); err != nil {
			return nil, err
		}
		s.Activity = append(s.Activity, ac)
	}
	return s, rows.Err()
}

// subtask status: keep "done" flag and status consistent, default by flag
func subStatus(st Subtask) string {
	switch st.Status {
	case "todo", "in_progress", "review":
		if st.Done {
			return "done"
		}
		return st.Status
	case "done":
		return "done"
	}
	if st.Done {
		return "done"
	}
	return "todo"
}
