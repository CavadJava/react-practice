package main

import (
	"database/sql"
	"fmt"

	_ "modernc.org/sqlite"
)

// bump when the schema changes; older dev databases are recreated
const schemaVersion = 5

// v4: 'paused' status — SQLite can't alter a CHECK, so rebuild tasks keeping all rows
const rebuildTasksV4 = `
PRAGMA foreign_keys=OFF;
BEGIN;
CREATE TABLE tasks_new (
  id          TEXT PRIMARY KEY,
  project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  code        TEXT NOT NULL,
  title       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'todo'   CHECK (status IN ('todo','in_progress','paused','review','done')),
  priority    TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high','critical')),
  env         TEXT NOT NULL DEFAULT 'dev'    CHECK (env IN ('dev','prod')),
  start_date  TEXT NOT NULL DEFAULT '',
  due_date    TEXT NOT NULL DEFAULT '',
  estimate    REAL NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  done_at     TEXT,
  paused_by    TEXT,
  pause_reason TEXT NOT NULL DEFAULT '',
  paused_at    TEXT
);
INSERT INTO tasks_new SELECT id,project_id,code,title,description,status,priority,env,start_date,due_date,estimate,created_at,updated_at,done_at,paused_by,pause_reason,paused_at FROM tasks;
DROP TABLE tasks;
ALTER TABLE tasks_new RENAME TO tasks;
CREATE INDEX IF NOT EXISTS idx_tasks_proj ON tasks(project_id);
CREATE INDEX IF NOT EXISTS idx_tasks_due  ON tasks(due_date);
COMMIT;
PRAGMA foreign_keys=ON;
`

const schema = `
CREATE TABLE IF NOT EXISTS meta (
  k TEXT PRIMARY KEY,
  v TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS workspaces (
  id               TEXT PRIMARY KEY,
  name             TEXT NOT NULL,
  focus_project_id TEXT,
  created_at       TEXT NOT NULL,
  pos              INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS projects (
  id           TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  key          TEXT NOT NULL,
  name         TEXT NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  seq          INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tasks (
  id          TEXT PRIMARY KEY,
  project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  code        TEXT NOT NULL,
  title       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'todo'   CHECK (status IN ('todo','in_progress','paused','review','done')),
  priority    TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high','critical')),
  env         TEXT NOT NULL DEFAULT 'dev'    CHECK (env IN ('dev','prod')),
  start_date  TEXT NOT NULL DEFAULT '',
  due_date    TEXT NOT NULL DEFAULT '',
  estimate    REAL NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  done_at     TEXT,
  paused_by    TEXT,
  pause_reason TEXT NOT NULL DEFAULT '',
  paused_at    TEXT
);
CREATE TABLE IF NOT EXISTS subtasks (
  id         TEXT PRIMARY KEY,
  task_id    TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  done       INTEGER NOT NULL DEFAULT 0,
  status     TEXT NOT NULL DEFAULT 'todo',
  priority   TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high','critical')),
  due_date   TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  done_at    TEXT,
  pos        INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS worklogs (
  id         TEXT PRIMARY KEY,
  task_id    TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  date       TEXT NOT NULL,
  hours      REAL NOT NULL DEFAULT 0,
  note       TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS activity (
  id         TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  task_id    TEXT,
  text       TEXT NOT NULL,
  at         TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_projects_ws  ON projects(workspace_id);
CREATE INDEX IF NOT EXISTS idx_tasks_proj   ON tasks(project_id);
CREATE INDEX IF NOT EXISTS idx_tasks_due    ON tasks(due_date);
CREATE INDEX IF NOT EXISTS idx_sub_task     ON subtasks(task_id);
CREATE INDEX IF NOT EXISTS idx_wl_task      ON worklogs(task_id);
CREATE INDEX IF NOT EXISTS idx_act_at       ON activity(at DESC);
`

var oldTables = []string{"activity", "worklogs", "subtasks", "tasks", "projects", "workspaces", "meta"}

func openDB(path string) (*sql.DB, error) {
	db, err := sql.Open("sqlite", path+"?_pragma=foreign_keys(1)&_pragma=journal_mode(WAL)&_pragma=busy_timeout(5000)")
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)

	var v int
	if err := db.QueryRow(`PRAGMA user_version`).Scan(&v); err != nil {
		return nil, err
	}
	var legacy int // v1 databases never set user_version: detect them by a missing column
	db.QueryRow(`SELECT COUNT(*) FROM pragma_table_info('projects') WHERE name='workspace_id'`).Scan(&legacy)
	var hasProjects int
	db.QueryRow(`SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='projects'`).Scan(&hasProjects)
	// v2 → v3: keep data, only add pause columns
	if v == 2 {
		for _, q := range []string{
			`ALTER TABLE tasks ADD COLUMN paused_by TEXT`,
			`ALTER TABLE tasks ADD COLUMN pause_reason TEXT NOT NULL DEFAULT ''`,
			`ALTER TABLE tasks ADD COLUMN paused_at TEXT`,
		} {
			if _, err := db.Exec(q); err != nil {
				return nil, fmt.Errorf("migrate v3: %w", err)
			}
		}
	}
	if v == 2 || v == 3 {
		if _, err := db.Exec(rebuildTasksV4); err != nil {
			db.Exec(`ROLLBACK`)
			db.Exec(`PRAGMA foreign_keys=ON`)
			return nil, fmt.Errorf("migrate v4: %w", err)
		}
	}
	// v5: subtask status for the board (keeps data)
	if v >= 2 && v < 5 {
		if _, err := db.Exec(`ALTER TABLE subtasks ADD COLUMN status TEXT NOT NULL DEFAULT 'todo'`); err != nil {
			return nil, fmt.Errorf("migrate v5: %w", err)
		}
		if _, err := db.Exec(`UPDATE subtasks SET status='done' WHERE done=1`); err != nil {
			return nil, fmt.Errorf("migrate v5: %w", err)
		}
	}
	if v < 2 && (v != 0 || (hasProjects == 1 && legacy == 0)) {
		for _, t := range oldTables {
			if _, err := db.Exec("DROP TABLE IF EXISTS " + t); err != nil {
				return nil, err
			}
		}
	}
	if _, err := db.Exec(schema); err != nil {
		return nil, fmt.Errorf("schema: %w", err)
	}
	if _, err := db.Exec(fmt.Sprintf(`PRAGMA user_version = %d`, schemaVersion)); err != nil {
		return nil, err
	}
	return db, nil
}
