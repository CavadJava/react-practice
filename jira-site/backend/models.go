package main

// JSON shapes match the frontend store (src/store.js) exactly.

type Workspace struct {
	ID             string  `json:"id"`
	Name           string  `json:"name"`
	FocusProjectID *string `json:"focusProjectId"`
	CreatedAt      string  `json:"createdAt"`
}

type Project struct {
	ID          string `json:"id"`
	WorkspaceID string `json:"workspaceId"`
	Key         string `json:"key"`
	Name        string `json:"name"`
	Description string `json:"description"`
	Seq         int    `json:"seq"`
	CreatedAt   string `json:"createdAt"`
}

type Subtask struct {
	ID        string  `json:"id"`
	Title     string  `json:"title"`
	Done      bool    `json:"done"`
	Status    string  `json:"status"`
	Priority  string  `json:"priority"`
	DueDate   string  `json:"dueDate"`
	CreatedAt string  `json:"createdAt"`
	DoneAt    *string `json:"doneAt"`
}

type Worklog struct {
	ID        string  `json:"id"`
	Date      string  `json:"date"`
	Hours     float64 `json:"hours"`
	Note      string  `json:"note"`
	CreatedAt string  `json:"createdAt"`
}

type Task struct {
	ID          string    `json:"id"`
	ProjectID   string    `json:"projectId"`
	Code        string    `json:"code"`
	Title       string    `json:"title"`
	Description string    `json:"description"`
	Status      string    `json:"status"`
	Priority    string    `json:"priority"`
	Env         string    `json:"env"`
	StartDate   string    `json:"startDate"`
	DueDate     string    `json:"dueDate"`
	Estimate    float64   `json:"estimate"`
	CreatedAt   string    `json:"createdAt"`
	UpdatedAt   string    `json:"updatedAt"`
	DoneAt      *string   `json:"doneAt"`
	PausedBy    *string   `json:"pausedBy"`
	PauseReason string    `json:"pauseReason"`
	PausedAt    *string   `json:"pausedAt"`
	Subtasks    []Subtask `json:"subtasks"`
	Worklogs    []Worklog `json:"worklogs"`
}

type Activity struct {
	ID        string  `json:"id"`
	ProjectID string  `json:"projectId"`
	TaskID    *string `json:"taskId"`
	Text      string  `json:"text"`
	At        string  `json:"at"`
}

type State struct {
	Workspaces        []Workspace `json:"workspaces"`
	ActiveWorkspaceID *string     `json:"activeWorkspaceId"`
	Projects          []Project   `json:"projects"`
	Tasks             []Task      `json:"tasks"`
	Activity          []Activity  `json:"activity"`
}

type StateEnvelope struct {
	Version   int64  `json:"version"`
	UpdatedAt string `json:"updatedAt"`
	State     *State `json:"state"`
}
