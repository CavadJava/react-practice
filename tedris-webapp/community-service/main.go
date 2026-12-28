// community-service: questions (posts), replies and likes for the interview
// site. Users are authenticated by platform-identity-service: every request's
// Bearer token is checked against the interview product's /access endpoint
// (so revoked tokens stop working), and the result is cached briefly.
package main

import (
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	_ "modernc.org/sqlite"
)

const productID = "7c422510-3bf7-4790-a0c0-7f48de4ffb66"

var (
	identityURL = env("IDENTITY_BASE_URL", "https://identity.myteslahubs.com")
	db          *sql.DB
	httpClient  = &http.Client{Timeout: 8 * time.Second}
)

func env(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}

const schema = `
PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  topic TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  author_id TEXT NOT NULL,
  author_name TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS posts_topic ON posts(topic, created_at);
CREATE TABLE IF NOT EXISTS replies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  author_id TEXT NOT NULL,
  author_name TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS replies_post ON replies(post_id, created_at);
CREATE TABLE IF NOT EXISTS profiles (
  user_id TEXT PRIMARY KEY,
  nick TEXT NOT NULL UNIQUE COLLATE NOCASE,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS views (
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  viewed_at TEXT NOT NULL,
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX IF NOT EXISTS views_user ON views(user_id, viewed_at);
CREATE TABLE IF NOT EXISTS bookmarks (
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (post_id, user_id)
);
CREATE TABLE IF NOT EXISTS likes (
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  PRIMARY KEY (post_id, user_id)
);`

func main() {
	var err error
	db, err = sql.Open("sqlite", env("DB_PATH", "community.db")+"?_pragma=busy_timeout(5000)")
	if err != nil {
		log.Fatal(err)
	}
	db.SetMaxOpenConns(1)
	if _, err = db.Exec(schema); err != nil {
		log.Fatal(err)
	}
	if err = migrate(); err != nil {
		log.Fatal(err)
	}
	// community-service import-interviews <file.json>: one-off admin import
	// of interview questions, run on the server (no HTTP, no credentials).
	if len(os.Args) == 3 && os.Args[1] == "import-interviews" {
		n, skipped, err := importInterviews(os.Args[2])
		if err != nil {
			log.Fatal(err)
		}
		log.Printf("imported %d, skipped %d (already present)", n, skipped)
		return
	}

	// community-service move-topic <old> <new>: re-points posts after a lesson
	// file was moved in the course tree, including the lesson link in answers.
	if len(os.Args) == 4 && os.Args[1] == "move-topic" {
		n, err := moveTopic(os.Args[2], os.Args[3])
		if err != nil {
			log.Fatal(err)
		}
		log.Printf("moved %d posts: %s -> %s", n, os.Args[2], os.Args[3])
		return
	}

	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/community/health", func(w http.ResponseWriter, r *http.Request) { writeJSON(w, 200, map[string]string{"status": "ok"}) })
	mux.HandleFunc("GET /api/community/posts", authed(listPosts))
	mux.HandleFunc("POST /api/community/posts", authed(createPost))
	mux.HandleFunc("GET /api/community/posts/{id}", authed(getPost))
	mux.HandleFunc("DELETE /api/community/posts/{id}", authed(deletePost))
	mux.HandleFunc("POST /api/community/posts/{id}/replies", authed(createReply))
	mux.HandleFunc("DELETE /api/community/replies/{id}", authed(deleteReply))
	mux.HandleFunc("POST /api/community/posts/{id}/like", authed(toggleLike))
	mux.HandleFunc("POST /api/community/posts/{id}/bookmark", authed(toggleBookmark))
	mux.HandleFunc("GET /api/community/me/activity", authed(getActivity))
	mux.HandleFunc("PUT /api/community/posts/{id}", authed(editPost))
	mux.HandleFunc("PUT /api/community/replies/{id}", authed(editReply))
	mux.HandleFunc("POST /api/community/posts/{id}/solve", authed(solvePost))
	mux.HandleFunc("PUT /api/community/replies/{id}/review", authed(reviewReply))
	mux.HandleFunc("GET /api/community/stats", authed(getStats))
	mux.HandleFunc("GET /api/community/me", authed(getMe))
	mux.HandleFunc("PUT /api/community/me", authed(updateMe))
	mux.HandleFunc("GET /api/community/users/{nick}", authed(getUser))

	addr := env("ADDR", "127.0.0.1:8095")
	log.Printf("community-service listening on %s", addr)
	log.Fatal(http.ListenAndServe(addr, cors(mux)))
}

// ---------- auth ----------

type user struct {
	ID    string
	Name  string
	Admin bool
	// course access, from identity /grants/me: All (admins) or granted
	// content paths; a grant on a folder covers everything beneath it.
	All   bool
	Paths []string
}

// canRead: same rule as the site's menu (auth.js canRead).
func (u user) canRead(topic string) bool {
	if u.All {
		return true
	}
	for _, g := range u.Paths {
		if g = strings.Trim(g, "/"); g != "" && (topic == g || strings.HasPrefix(topic, g+"/")) {
			return true
		}
	}
	return false
}

// topicCond: SQL filter on p.topic for the caller's granted paths.
func (u user) topicCond() (string, []any) {
	if u.All {
		return "", nil
	}
	var parts []string
	var args []any
	for _, g := range u.Paths {
		if g = strings.Trim(g, "/"); g != "" {
			parts = append(parts, `(p.topic = ? OR p.topic LIKE ? ESCAPE '\')`)
			args = append(args, g, likeEscape(g)+"/%")
		}
	}
	if len(parts) == 0 {
		return "0", nil
	}
	return "(" + strings.Join(parts, " OR ") + ")", args
}

// postVisible writes 404 unless the post exists and its course is readable
// (a hidden post looks the same as a missing one).
func postVisible(w http.ResponseWriter, id int64, u user) bool {
	var topic string
	if err := db.QueryRow(`SELECT topic FROM posts WHERE id = ?`, id).Scan(&topic); err != nil || !u.canRead(topic) {
		writeErr(w, 404, "post tapılmadı")
		return false
	}
	return true
}

type cached struct {
	u   user
	exp time.Time
}

var (
	cacheMu sync.Mutex
	cache   = map[string]cached{}
)

type ctxHandler func(w http.ResponseWriter, r *http.Request, u user)

func authed(h ctxHandler) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		tok := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
		if tok == "" || tok == r.Header.Get("Authorization") {
			writeErr(w, 401, "giriş tələb olunur")
			return
		}
		u, err := resolveUser(tok)
		if err != nil {
			writeErr(w, 401, err.Error())
			return
		}
		h(w, r, u)
	}
}

func resolveUser(tok string) (user, error) {
	cacheMu.Lock()
	c, ok := cache[tok]
	cacheMu.Unlock()
	if ok && time.Now().Before(c.exp) {
		return c.u, nil
	}
	var access struct {
		Access string `json:"access"`
	}
	if err := identityGet("/api/v1/products/"+productID+"/access", tok, &access); err != nil || access.Access != "full" {
		return user{}, errors.New("token etibarsızdır və ya icazə yoxdur")
	}
	// identity accepted the token, so its claims can be trusted.
	claims := decodeClaims(tok)
	u := user{ID: claims.UserID, Admin: claims.Role == "admin" || claims.Role == "superadmin"}
	if u.ID == "" {
		return user{}, errors.New("token-də user_id yoxdur")
	}
	// fail closed: if grants cannot be read the user sees no course content
	u.All = u.Admin
	if !u.All {
		var g struct {
			All   bool     `json:"all"`
			Paths []string `json:"paths"`
		}
		if err := identityGet("/api/v1/products/"+productID+"/grants/me", tok, &g); err == nil {
			u.All, u.Paths = g.All, g.Paths
		}
	}
	var p struct{ Name, Username string }
	defer func() { ensureProfile(u.ID, p.Username) }()
	_ = identityGet("/api/v1/users/"+u.ID, tok, &p)
	u.Name = strings.TrimSpace(p.Name)
	if u.Name == "" {
		u.Name = p.Username
	}
	if u.Name == "" {
		u.Name = "İstifadəçi"
	}
	cacheMu.Lock()
	if len(cache) > 5000 {
		cache = map[string]cached{}
	}
	cache[tok] = cached{u, time.Now().Add(time.Minute)}
	cacheMu.Unlock()
	return u, nil
}

func identityGet(path, tok string, out any) error {
	req, _ := http.NewRequest("GET", identityURL+path, nil)
	req.Header.Set("Authorization", "Bearer "+tok)
	resp, err := httpClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	var body struct {
		Success bool            `json:"success"`
		Data    json.RawMessage `json:"data"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&body); err != nil {
		return err
	}
	if resp.StatusCode != 200 || !body.Success {
		return errors.New("identity rejected")
	}
	return json.Unmarshal(body.Data, out)
}

type claims struct {
	UserID string `json:"user_id"`
	Role   string `json:"system_role"`
}

func decodeClaims(tok string) claims {
	var c claims
	parts := strings.Split(tok, ".")
	if len(parts) < 2 {
		return c
	}
	raw, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err == nil {
		_ = json.Unmarshal(raw, &c)
	}
	return c
}

// ---------- handlers ----------

type post struct {
	ID         int64   `json:"id"`
	Topic      string  `json:"topic"`
	Title      string  `json:"title"`
	Body       string  `json:"body"`
	AuthorID   string  `json:"author_id"`
	AuthorName string  `json:"author_name"`
	AuthorNick string  `json:"author_nick"`
	CreatedAt  string  `json:"created_at"`
	Replies    int     `json:"reply_count"`
	Likes      int     `json:"like_count"`
	Liked      bool    `json:"liked"`
	EditedAt   string  `json:"edited_at,omitempty"`
	SolvedID   int64   `json:"solved_reply_id,omitempty"`
	Kind       string  `json:"kind"`
	Difficulty string  `json:"difficulty,omitempty"`
	Model      string  `json:"model_answer,omitempty"`
	ModelHid   bool    `json:"model_answer_hidden,omitempty"`
	Views      int     `json:"view_count"`
	Saved      bool    `json:"bookmarked"`
	Answered   bool    `json:"answered_by_me"`
	CanDelete  bool    `json:"can_delete"`
	CanEdit    bool    `json:"can_edit"`
	ReplyList  []reply `json:"replies,omitempty"` // getPost always sends [] (see getPostJSON)
}

type reply struct {
	ID         int64  `json:"id"`
	Body       string `json:"body"`
	AuthorID   string `json:"author_id"`
	AuthorName string `json:"author_name"`
	AuthorNick string `json:"author_nick"`
	CreatedAt  string `json:"created_at"`
	EditedAt   string `json:"edited_at,omitempty"`
	Accepted   bool   `json:"accepted"`
	Score      int    `json:"score,omitempty"`
	Feedback   string `json:"feedback,omitempty"`
	ReviewedAt string `json:"reviewed_at,omitempty"`
	CanDelete  bool   `json:"can_delete"`
	CanEdit    bool   `json:"can_edit"`
}

const postCols = `p.id, p.topic, p.title, p.body, p.author_id, p.author_name,
  COALESCE((SELECT nick FROM profiles pr WHERE pr.user_id = p.author_id), ''), p.created_at,
  (SELECT COUNT(*) FROM replies r WHERE r.post_id = p.id) AS reply_count,
  (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) AS like_count,
  EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = ?),
  COALESCE(p.edited_at, ''), COALESCE(p.solved_reply_id, 0),
  p.kind, p.difficulty, p.model_answer,
  (SELECT COUNT(*) FROM views v WHERE v.post_id = p.id) AS view_count,
  EXISTS(SELECT 1 FROM bookmarks b WHERE b.post_id = p.id AND b.user_id = ?),
  EXISTS(SELECT 1 FROM replies ar WHERE ar.post_id = p.id AND ar.author_id = ?)`

func scanPost(row interface{ Scan(...any) error }, u user) (post, error) {
	var p post
	err := row.Scan(&p.ID, &p.Topic, &p.Title, &p.Body, &p.AuthorID, &p.AuthorName, &p.AuthorNick, &p.CreatedAt, &p.Replies, &p.Likes, &p.Liked, &p.EditedAt, &p.SolvedID, &p.Kind, &p.Difficulty, &p.Model, &p.Views, &p.Saved, &p.Answered)
	p.CanDelete = u.Admin || p.AuthorID == u.ID
	p.CanEdit = u.Admin || p.AuthorID == u.ID
	// No extra query here: scanPost runs while rows are open on the single
	// connection, so a nested query would deadlock.
	if err == nil && p.Kind == "interview" && !u.Admin && p.Model != "" && !p.Answered {
		// The model answer opens only after the candidate has answered.
		p.Model, p.ModelHid = "", true
	}
	return p, err
}

// GET /posts?topic=&author=&q=&sort=new|top|unanswered|solved&offset=&limit=
func listPosts(w http.ResponseWriter, r *http.Request, u user) {
	qs := r.URL.Query()
	conds := []string{`p.kind = ?`}
	args := []any{"question"}
	if qs.Get("kind") == "interview" {
		args[0] = "interview"
		if d := qs.Get("difficulty"); d != "" {
			conds = append(conds, `p.difficulty = ?`)
			args = append(args, d)
		}
	} else if qs.Get("kind") == "all" {
		conds, args = nil, nil
	}
	if c, a := u.topicCond(); c != "" {
		conds = append(conds, c)
		args = append(args, a...)
	}
	if a := qs.Get("author"); a != "" {
		conds = append(conds, `p.author_id = ?`)
		args = append(args, a)
	}
	if t := qs.Get("topic"); t != "" {
		// A topic also matches lessons beneath it (a folder shows its children's questions).
		conds = append(conds, `(p.topic = ? OR p.topic LIKE ? ESCAPE '\')`)
		args = append(args, t, likeEscape(t)+"/%")
	}
	if q := strings.TrimSpace(qs.Get("q")); q != "" {
		for _, word := range strings.Fields(q) {
			conds = append(conds, `(p.title LIKE ? ESCAPE '\' OR p.body LIKE ? ESCAPE '\')`)
			pat := "%" + likeEscape(word) + "%"
			args = append(args, pat, pat)
		}
	}
	order := `p.id DESC`
	var orderArgs []any
	// mine=: the caller's own activity lists.
	switch qs.Get("mine") {
	case "asked":
		conds = append(conds, `p.author_id = ?`)
		args = append(args, u.ID)
	case "answered":
		conds = append(conds, `EXISTS(SELECT 1 FROM replies r WHERE r.post_id = p.id AND r.author_id = ?)`)
		args = append(args, u.ID)
	case "liked":
		conds = append(conds, `EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = ?)`)
		args = append(args, u.ID)
	case "saved":
		conds = append(conds, `EXISTS(SELECT 1 FROM bookmarks b WHERE b.post_id = p.id AND b.user_id = ?)`)
		args = append(args, u.ID)
		order = `(SELECT created_at FROM bookmarks b WHERE b.post_id = p.id AND b.user_id = ?) DESC, p.id DESC`
		orderArgs = []any{u.ID}
	case "unviewed":
		// for "continue where you left off": combine with sort=lesson
		conds = append(conds, `NOT EXISTS(SELECT 1 FROM views v WHERE v.post_id = p.id AND v.user_id = ?)`)
		args = append(args, u.ID)
	case "viewed":
		conds = append(conds, `EXISTS(SELECT 1 FROM views v WHERE v.post_id = p.id AND v.user_id = ?)`)
		args = append(args, u.ID)
		order = `(SELECT viewed_at FROM views v WHERE v.post_id = p.id AND v.user_id = ?) DESC, p.id DESC`
		orderArgs = []any{u.ID}
	}
	switch qs.Get("sort") {
	case "top":
		order, orderArgs = `like_count * 2 + reply_count DESC, view_count DESC, p.id DESC`, nil
	case "views":
		order, orderArgs = `view_count DESC, p.id DESC`, nil
	case "lesson":
		// course order: lesson paths carry numeric prefixes (01-, 05-…), so
		// topic order follows the course; within a lesson, insertion order.
		order, orderArgs = `p.topic, CASE p.difficulty WHEN 'junior' THEN 0 WHEN 'middle' THEN 1 WHEN 'senior' THEN 2 ELSE 3 END, p.id`, nil
	case "unanswered":
		conds = append(conds, `NOT EXISTS(SELECT 1 FROM replies r WHERE r.post_id = p.id)`)
	case "solved":
		conds = append(conds, `p.solved_reply_id IS NOT NULL`)
	}
	where := ""
	if len(conds) > 0 {
		where = ` WHERE ` + strings.Join(conds, " AND ")
	}
	limit := clampInt(qs.Get("limit"), 20, 1, 50)
	offset := clampInt(qs.Get("offset"), 0, 0, 1_000_000)

	var total int
	if err := db.QueryRow(`SELECT COUNT(*) FROM posts p`+where, args...).Scan(&total); err != nil {
		log.Print("count: ", err)
		writeErr(w, 500, "db xətası")
		return
	}
	rows, err := db.Query(`SELECT `+postCols+` FROM posts p`+where+` ORDER BY `+order+` LIMIT ? OFFSET ?`,
		append(append(append([]any{u.ID, u.ID, u.ID}, args...), orderArgs...), limit, offset)...)
	if err != nil {
		log.Print("list: ", err)
		writeErr(w, 500, "db xətası")
		return
	}
	defer rows.Close()
	out := []post{}
	for rows.Next() {
		p, err := scanPost(rows, u)
		if err != nil {
			writeErr(w, 500, "db xətası")
			return
		}
		if rs := []rune(p.Body); len(rs) > 280 {
			p.Body = string(rs[:280]) + "…"
		}
		out = append(out, p)
	}
	writeJSON(w, 200, map[string]any{"items": out, "total": total, "has_more": offset+len(out) < total})
}

func likeEscape(s string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(s)
}

func clampInt(raw string, def, lo, hi int) int {
	n, err := strconv.Atoi(raw)
	if err != nil {
		return def
	}
	return max(lo, min(hi, n))
}

func getPost(w http.ResponseWriter, r *http.Request, u user) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	if !postVisible(w, id, u) {
		return
	}
	if r.Method == http.MethodGet && exists(`SELECT 1 FROM posts WHERE id = ?`, id) {
		_, _ = db.Exec(`INSERT INTO views(post_id, user_id, viewed_at) VALUES(?,?,?)
			ON CONFLICT(post_id, user_id) DO UPDATE SET viewed_at = excluded.viewed_at`, id, u.ID, nowFine())
	}
	p, err := scanPost(db.QueryRow(`SELECT `+postCols+` FROM posts p WHERE p.id = ?`, u.ID, u.ID, u.ID, id), u)
	if errors.Is(err, sql.ErrNoRows) {
		writeErr(w, 404, "post tapılmadı")
		return
	} else if err != nil {
		writeErr(w, 500, "db xətası")
		return
	}
	// Interview answers are private: a candidate sees only their own answer,
	// admins see every answer.
	rq := `SELECT r.id, r.body, r.author_id, r.author_name, COALESCE(pr.nick, ''), r.created_at, COALESCE(r.edited_at, ''),
		COALESCE(r.score, 0), r.feedback, COALESCE(r.reviewed_at, '')
		FROM replies r LEFT JOIN profiles pr ON pr.user_id = r.author_id WHERE r.post_id = ?`
	rargs := []any{id}
	if p.Kind == "interview" && !u.Admin {
		rq += ` AND r.author_id = ?`
		rargs = append(rargs, u.ID)
	}
	rows, err := db.Query(rq+` ORDER BY r.id`, rargs...)
	if err != nil {
		writeErr(w, 500, "db xətası")
		return
	}
	defer rows.Close()
	p.ReplyList = []reply{}
	for rows.Next() {
		var rp reply
		if err := rows.Scan(&rp.ID, &rp.Body, &rp.AuthorID, &rp.AuthorName, &rp.AuthorNick, &rp.CreatedAt, &rp.EditedAt, &rp.Score, &rp.Feedback, &rp.ReviewedAt); err != nil {
			writeErr(w, 500, "db xətası")
			return
		}
		rp.CanDelete = u.Admin || rp.AuthorID == u.ID
		rp.CanEdit = u.Admin || rp.AuthorID == u.ID
		if p.Kind == "interview" && !u.Admin && rp.ReviewedAt != "" {
			// Graded answers are final for the candidate.
			rp.CanEdit, rp.CanDelete = false, false
		}
		rp.Accepted = rp.ID == p.SolvedID
		p.ReplyList = append(p.ReplyList, rp)
	}
	// omitempty would drop an empty list; the detail view always needs one.
	out := map[string]any{}
	b, _ := json.Marshal(p)
	_ = json.Unmarshal(b, &out)
	out["replies"] = p.ReplyList
	writeJSON(w, 200, out)
}

func createPost(w http.ResponseWriter, r *http.Request, u user) {
	var in struct {
		Topic, Title, Body, Kind, Difficulty string
		ModelAnswer                          string `json:"model_answer"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	in.Topic, in.Title, in.Body = strings.Trim(strings.TrimSpace(in.Topic), "/"), strings.TrimSpace(in.Title), strings.TrimSpace(in.Body)
	if in.Kind == "" {
		in.Kind = "question"
	}
	if !validInterview(w, u, in.Kind, in.Difficulty, in.ModelAnswer) {
		return
	}
	if in.Topic != "" && !u.canRead(in.Topic) {
		writeErr(w, 403, "bu kursa icazəniz yoxdur")
		return
	}
	switch {
	case in.Topic == "" || len(in.Topic) > 300:
		writeErr(w, 400, "mövzu seçilməyib")
		return
	case in.Title == "" || len([]rune(in.Title)) > 200:
		writeErr(w, 400, "başlıq 1–200 simvol olmalıdır")
		return
	case in.Body == "" || len([]rune(in.Body)) > 10000:
		writeErr(w, 400, "mətn 1–10000 simvol olmalıdır")
		return
	}
	res, err := db.Exec(`INSERT INTO posts(topic, title, body, author_id, author_name, created_at, kind, difficulty, model_answer) VALUES(?,?,?,?,?,?,?,?,?)`,
		in.Topic, in.Title, in.Body, u.ID, u.Name, now(), in.Kind, in.Difficulty, strings.TrimSpace(in.ModelAnswer))
	if err != nil {
		writeErr(w, 500, "db xətası")
		return
	}
	id, _ := res.LastInsertId()
	p, _ := scanPost(db.QueryRow(`SELECT `+postCols+` FROM posts p WHERE p.id = ?`, u.ID, u.ID, u.ID, id), u)
	writeJSON(w, 201, p)
}

func createReply(w http.ResponseWriter, r *http.Request, u user) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	if !postVisible(w, id, u) {
		return
	}
	var in struct{ Body string }
	if !readJSON(w, r, &in) {
		return
	}
	in.Body = strings.TrimSpace(in.Body)
	if in.Body == "" || len([]rune(in.Body)) > 10000 {
		writeErr(w, 400, "mətn 1–10000 simvol olmalıdır")
		return
	}
	var kind string
	if err := db.QueryRow(`SELECT kind FROM posts WHERE id = ?`, id).Scan(&kind); err != nil {
		writeErr(w, 404, "post tapılmadı")
		return
	}
	if kind == "interview" && exists(`SELECT 1 FROM replies WHERE post_id = ? AND author_id = ?`, id, u.ID) {
		writeErr(w, 409, "bu suala artıq cavab vermisiniz — cavabınızı redaktə edin")
		return
	}
	res, err := db.Exec(`INSERT INTO replies(post_id, body, author_id, author_name, created_at) VALUES(?,?,?,?,?)`, id, in.Body, u.ID, u.Name, now())
	if err != nil {
		writeErr(w, 500, "db xətası")
		return
	}
	rid, _ := res.LastInsertId()
	writeJSON(w, 201, reply{ID: rid, Body: in.Body, AuthorID: u.ID, AuthorName: u.Name, AuthorNick: nickOf(u.ID), CreatedAt: now(), CanDelete: true, CanEdit: true})
}

func deletePost(w http.ResponseWriter, r *http.Request, u user) {
	deleteOwned(w, r, u, "posts")
}

func deleteReply(w http.ResponseWriter, r *http.Request, u user) {
	deleteOwned(w, r, u, "replies")
}

// table is a fixed identifier from the callers above, never user input.
func deleteOwned(w http.ResponseWriter, r *http.Request, u user, table string) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var author string
	err := db.QueryRow(`SELECT author_id FROM `+table+` WHERE id = ?`, id).Scan(&author)
	if errors.Is(err, sql.ErrNoRows) {
		writeErr(w, 404, "tapılmadı")
		return
	} else if err != nil {
		writeErr(w, 500, "db xətası")
		return
	}
	if author != u.ID && !u.Admin {
		writeErr(w, 403, "bunu silmək icazəniz yoxdur")
		return
	}
	if table == "replies" {
		_, _ = db.Exec(`UPDATE posts SET solved_reply_id = NULL WHERE solved_reply_id = ?`, id)
	}
	if _, err := db.Exec(`DELETE FROM `+table+` WHERE id = ?`, id); err != nil {
		writeErr(w, 500, "db xətası")
		return
	}
	w.WriteHeader(204)
}

func toggleLike(w http.ResponseWriter, r *http.Request, u user) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	if !postVisible(w, id, u) {
		return
	}
	if !exists(`SELECT 1 FROM posts WHERE id = ?`, id) {
		writeErr(w, 404, "post tapılmadı")
		return
	}
	res, err := db.Exec(`DELETE FROM likes WHERE post_id = ? AND user_id = ?`, id, u.ID)
	if err != nil {
		writeErr(w, 500, "db xətası")
		return
	}
	liked := false
	if n, _ := res.RowsAffected(); n == 0 {
		if _, err := db.Exec(`INSERT INTO likes(post_id, user_id) VALUES(?,?)`, id, u.ID); err != nil {
			writeErr(w, 500, "db xətası")
			return
		}
		liked = true
	}
	var count int
	_ = db.QueryRow(`SELECT COUNT(*) FROM likes WHERE post_id = ?`, id).Scan(&count)
	writeJSON(w, 200, map[string]any{"liked": liked, "like_count": count})
}

// ---------- interview ----------

var difficulties = map[string]bool{"junior": true, "middle": true, "senior": true}

// validInterview: only admins create interview questions; they need a difficulty.
func validInterview(w http.ResponseWriter, u user, kind, difficulty, model string) bool {
	switch kind {
	case "question":
		return true
	case "interview":
		if !u.Admin {
			writeErr(w, 403, "interview sualını yalnız admin verə bilər")
			return false
		}
		if !difficulties[difficulty] {
			writeErr(w, 400, "çətinlik junior, middle və ya senior olmalıdır")
			return false
		}
		if len([]rune(model)) > 10000 {
			writeErr(w, 400, "nümunə cavab ən çox 10000 simvol ola bilər")
			return false
		}
		return true
	}
	writeErr(w, 400, "yanlış post növü")
	return false
}

// PUT /replies/{id}/review {score 1–5, feedback}: an admin grades a
// candidate's interview answer; score 0 removes the grade.
func reviewReply(w http.ResponseWriter, r *http.Request, u user) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	if !u.Admin {
		writeErr(w, 403, "yalnız admin qiymətləndirə bilər")
		return
	}
	var in struct {
		Score    int    `json:"score"`
		Feedback string `json:"feedback"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	in.Feedback = strings.TrimSpace(in.Feedback)
	if in.Score < 0 || in.Score > 5 || len([]rune(in.Feedback)) > 5000 {
		writeErr(w, 400, "bal 1–5, rəy ən çox 5000 simvol olmalıdır")
		return
	}
	if !exists(`SELECT 1 FROM replies re JOIN posts p ON p.id = re.post_id WHERE re.id = ? AND p.kind = 'interview'`, id) {
		writeErr(w, 404, "interview cavabı tapılmadı")
		return
	}
	var err error
	if in.Score == 0 {
		_, err = db.Exec(`UPDATE replies SET score = NULL, feedback = '', reviewed_at = NULL WHERE id = ?`, id)
	} else {
		_, err = db.Exec(`UPDATE replies SET score = ?, feedback = ?, reviewed_at = ? WHERE id = ?`, in.Score, in.Feedback, now(), id)
	}
	if err != nil {
		writeErr(w, 500, "db xətası")
		return
	}
	writeJSON(w, 200, map[string]any{"id": id, "score": in.Score, "feedback": in.Feedback})
}

// importInterviews inserts interview questions authored by a system
// "interviewer" account. Questions already present (same topic + title)
// are skipped, so the import can be re-run safely.
func importInterviews(path string) (int, int, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return 0, 0, err
	}
	var items []struct {
		Topic, Title, Body, Difficulty string
		ModelAnswer                    string `json:"model_answer"`
	}
	if err := json.Unmarshal(raw, &items); err != nil {
		return 0, 0, err
	}
	const authorID, authorName = "system:interviewer", "Interviewer"
	ensureProfile(authorID, "interviewer")
	n, skipped := 0, 0
	for _, it := range items {
		if !difficulties[it.Difficulty] || it.Topic == "" || it.Title == "" || it.Body == "" ||
			len([]rune(it.Title)) > 200 || len([]rune(it.Body)) > 10000 || len([]rune(it.ModelAnswer)) > 10000 {
			return n, skipped, fmt.Errorf("invalid item %q", it.Title)
		}
		if exists(`SELECT 1 FROM posts WHERE kind = 'interview' AND topic = ? AND title = ?`, it.Topic, it.Title) {
			skipped++
			continue
		}
		if _, err := db.Exec(`INSERT INTO posts(topic, title, body, author_id, author_name, created_at, kind, difficulty, model_answer)
			VALUES(?,?,?,?,?,?,'interview',?,?)`, it.Topic, it.Title, it.Body, authorID, authorName, now(), it.Difficulty, it.ModelAnswer); err != nil {
			return n, skipped, err
		}
		n++
	}
	return n, skipped, nil
}

// ---------- bookmarks / activity ----------

func toggleBookmark(w http.ResponseWriter, r *http.Request, u user) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	if !postVisible(w, id, u) {
		return
	}
	if !exists(`SELECT 1 FROM posts WHERE id = ?`, id) {
		writeErr(w, 404, "post tapılmadı")
		return
	}
	res, err := db.Exec(`DELETE FROM bookmarks WHERE post_id = ? AND user_id = ?`, id, u.ID)
	if err != nil {
		writeErr(w, 500, "db xətası")
		return
	}
	saved := false
	if n, _ := res.RowsAffected(); n == 0 {
		if _, err := db.Exec(`INSERT INTO bookmarks(post_id, user_id, created_at) VALUES(?,?,?)`, id, u.ID, now()); err != nil {
			writeErr(w, 500, "db xətası")
			return
		}
		saved = true
	}
	writeJSON(w, 200, map[string]any{"bookmarked": saved})
}

// GET /me/activity: counts for the "my activity" menu.
func getActivity(w http.ResponseWriter, r *http.Request, u user) {
	var a struct {
		Asked    int `json:"asked"`
		Answered int `json:"answered"`
		Viewed   int `json:"viewed"`
		Liked    int `json:"liked"`
		Saved    int `json:"saved"`
	}
	err := db.QueryRow(`SELECT
		(SELECT COUNT(*) FROM posts WHERE author_id = ?1),
		(SELECT COUNT(DISTINCT post_id) FROM replies WHERE author_id = ?1),
		(SELECT COUNT(*) FROM views WHERE user_id = ?1),
		(SELECT COUNT(*) FROM likes WHERE user_id = ?1),
		(SELECT COUNT(*) FROM bookmarks WHERE user_id = ?1)`, u.ID).
		Scan(&a.Asked, &a.Answered, &a.Viewed, &a.Liked, &a.Saved)
	if err != nil {
		writeErr(w, 500, "db xətası")
		return
	}
	writeJSON(w, 200, a)
}

// ---------- edit / solve / stats ----------

func migrate() error {
	for _, c := range [][2]string{
		{"posts", "edited_at TEXT"},
		{"posts", "solved_reply_id INTEGER"},
		{"replies", "edited_at TEXT"},
		{"posts", "kind TEXT NOT NULL DEFAULT 'question'"},
		{"posts", "difficulty TEXT NOT NULL DEFAULT ''"},
		{"posts", "model_answer TEXT NOT NULL DEFAULT ''"},
		{"replies", "score INTEGER"},
		{"replies", "feedback TEXT NOT NULL DEFAULT ''"},
		{"replies", "reviewed_at TEXT"},
	} {
		col := strings.Fields(c[1])[0]
		if !exists(`SELECT 1 FROM pragma_table_info('`+c[0]+`') WHERE name = ?`, col) {
			if _, err := db.Exec(`ALTER TABLE ` + c[0] + ` ADD COLUMN ` + c[1]); err != nil {
				return err
			}
		}
	}
	return nil
}

func authorOf(table string, id int64) (string, error) {
	var a string
	err := db.QueryRow(`SELECT author_id FROM `+table+` WHERE id = ?`, id).Scan(&a)
	return a, err
}

func editPost(w http.ResponseWriter, r *http.Request, u user) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var in struct {
		Title, Body, Difficulty string
		ModelAnswer             *string `json:"model_answer"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	in.Title, in.Body = strings.TrimSpace(in.Title), strings.TrimSpace(in.Body)
	if in.Title == "" || len([]rune(in.Title)) > 200 || in.Body == "" || len([]rune(in.Body)) > 10000 {
		writeErr(w, 400, "başlıq 1–200, mətn 1–10000 simvol olmalıdır")
		return
	}
	author, err := authorOf("posts", id)
	if errors.Is(err, sql.ErrNoRows) {
		writeErr(w, 404, "post tapılmadı")
		return
	}
	if author != u.ID && !u.Admin {
		writeErr(w, 403, "yalnız müəllif və ya admin redaktə edə bilər")
		return
	}
	if _, err := db.Exec(`UPDATE posts SET title = ?, body = ?, edited_at = ? WHERE id = ?`, in.Title, in.Body, now(), id); err != nil {
		writeErr(w, 500, "db xətası")
		return
	}
	var kind string
	_ = db.QueryRow(`SELECT kind FROM posts WHERE id = ?`, id).Scan(&kind)
	if kind == "interview" && u.Admin {
		if in.Difficulty != "" {
			if !validInterview(w, u, kind, in.Difficulty, "") {
				return
			}
			_, _ = db.Exec(`UPDATE posts SET difficulty = ? WHERE id = ?`, in.Difficulty, id)
		}
		if in.ModelAnswer != nil {
			_, _ = db.Exec(`UPDATE posts SET model_answer = ? WHERE id = ?`, strings.TrimSpace(*in.ModelAnswer), id)
		}
	}
	getPost(w, r, u)
}

func editReply(w http.ResponseWriter, r *http.Request, u user) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var in struct{ Body string }
	if !readJSON(w, r, &in) {
		return
	}
	in.Body = strings.TrimSpace(in.Body)
	if in.Body == "" || len([]rune(in.Body)) > 10000 {
		writeErr(w, 400, "mətn 1–10000 simvol olmalıdır")
		return
	}
	author, err := authorOf("replies", id)
	if errors.Is(err, sql.ErrNoRows) {
		writeErr(w, 404, "cavab tapılmadı")
		return
	}
	if author != u.ID && !u.Admin {
		writeErr(w, 403, "yalnız müəllif və ya admin redaktə edə bilər")
		return
	}
	if !u.Admin && exists(`SELECT 1 FROM replies WHERE id = ? AND reviewed_at IS NOT NULL`, id) {
		writeErr(w, 403, "cavab qiymətləndirilib, artıq dəyişmək olmur")
		return
	}
	ts := now()
	if _, err := db.Exec(`UPDATE replies SET body = ?, edited_at = ? WHERE id = ?`, in.Body, ts, id); err != nil {
		writeErr(w, 500, "db xətası")
		return
	}
	writeJSON(w, 200, map[string]any{"id": id, "body": in.Body, "edited_at": ts})
}

// POST /posts/{id}/solve {reply_id}: the question's author (or an admin)
// marks the answer that solved it; reply_id 0 clears the mark.
func solvePost(w http.ResponseWriter, r *http.Request, u user) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	if !postVisible(w, id, u) {
		return
	}
	var in struct {
		ReplyID int64 `json:"reply_id"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	author, err := authorOf("posts", id)
	if errors.Is(err, sql.ErrNoRows) {
		writeErr(w, 404, "post tapılmadı")
		return
	}
	if author != u.ID && !u.Admin {
		writeErr(w, 403, "yalnız sualın müəllifi cavabı qəbul edə bilər")
		return
	}
	if exists(`SELECT 1 FROM posts WHERE id = ? AND kind = 'interview'`, id) {
		writeErr(w, 400, "interview suallarında cavablar bal ilə qiymətləndirilir")
		return
	}
	var val any
	if in.ReplyID > 0 {
		if !exists(`SELECT 1 FROM replies WHERE id = ? AND post_id = ?`, in.ReplyID, id) {
			writeErr(w, 400, "cavab bu suala aid deyil")
			return
		}
		val = in.ReplyID
	}
	if _, err := db.Exec(`UPDATE posts SET solved_reply_id = ? WHERE id = ?`, val, id); err != nil {
		writeErr(w, 500, "db xətası")
		return
	}
	writeJSON(w, 200, map[string]any{"solved_reply_id": in.ReplyID})
}

type contributor struct {
	Nick    string `json:"nick"`
	Posts   int    `json:"post_count"`
	Replies int    `json:"reply_count"`
	Likes   int    `json:"likes_received"`
	Score   int    `json:"score"`
}

func getStats(w http.ResponseWriter, r *http.Request, u user) {
	var st struct {
		Posts   int           `json:"posts"`
		Replies int           `json:"replies"`
		Members int           `json:"members"`
		Solved  int           `json:"solved"`
		Top     []contributor `json:"top_contributors"`
	}
	err := db.QueryRow(`SELECT (SELECT COUNT(*) FROM posts), (SELECT COUNT(*) FROM replies),
		(SELECT COUNT(*) FROM profiles), (SELECT COUNT(*) FROM posts WHERE solved_reply_id IS NOT NULL)`).
		Scan(&st.Posts, &st.Replies, &st.Members, &st.Solved)
	if err != nil {
		writeErr(w, 500, "db xətası")
		return
	}
	// score: question 2, answer 3, accepted answer 10, like received 1
	rows, err := db.Query(`SELECT nick, pc, rc, lc, pc*2 + rc*3 + ac*10 + lc AS score FROM (
		SELECT pr.nick,
		  (SELECT COUNT(*) FROM posts WHERE author_id = pr.user_id) pc,
		  (SELECT COUNT(*) FROM replies WHERE author_id = pr.user_id) rc,
		  (SELECT COUNT(*) FROM replies re JOIN posts po ON po.solved_reply_id = re.id WHERE re.author_id = pr.user_id) ac,
		  (SELECT COUNT(*) FROM likes l JOIN posts po ON po.id = l.post_id WHERE po.author_id = pr.user_id) lc
		FROM profiles pr) WHERE pc + rc > 0 ORDER BY score DESC, nick LIMIT 5`)
	if err != nil {
		writeErr(w, 500, "db xətası")
		return
	}
	defer rows.Close()
	st.Top = []contributor{}
	for rows.Next() {
		var c contributor
		if err := rows.Scan(&c.Nick, &c.Posts, &c.Replies, &c.Likes, &c.Score); err != nil {
			writeErr(w, 500, "db xətası")
			return
		}
		st.Top = append(st.Top, c)
	}
	writeJSON(w, 200, st)
}

// ---------- profiles ----------

var nickRe = regexp.MustCompile(`^[A-Za-z0-9_.]{3,30}$`)

// ensureProfile gives a user a nick on first sight: their identity username
// if it is valid and free, otherwise "user<N>".
func ensureProfile(userID, username string) {
	if exists(`SELECT 1 FROM profiles WHERE user_id = ?`, userID) {
		return
	}
	base := strings.ToLower(username)
	if !nickRe.MatchString(base) {
		base = "user"
	}
	start := 0
	if base == "user" {
		start = 1
	}
	for i := start; i < start+1000; i++ {
		nick := base
		if i > 0 {
			nick = fmt.Sprintf("%s%d", base, i)
		}
		if _, err := db.Exec(`INSERT INTO profiles(user_id, nick, created_at) VALUES(?,?,?)`, userID, nick, now()); err == nil {
			return
		}
		if exists(`SELECT 1 FROM profiles WHERE user_id = ?`, userID) {
			return
		}
	}
}

func nickOf(userID string) string {
	var n string
	_ = db.QueryRow(`SELECT nick FROM profiles WHERE user_id = ?`, userID).Scan(&n)
	return n
}

type profile struct {
	UserID    string `json:"user_id"`
	Nick      string `json:"nick"`
	Name      string `json:"name,omitempty"`
	Posts     int    `json:"post_count"`
	Replies   int    `json:"reply_count"`
	Likes     int    `json:"likes_received"`
	CreatedAt string `json:"created_at"`
	IsMe      bool   `json:"is_me"`
}

func loadProfile(where string, arg any, u user) (profile, error) {
	var p profile
	err := db.QueryRow(`SELECT user_id, nick, created_at,
		(SELECT COUNT(*) FROM posts WHERE author_id = pr.user_id),
		(SELECT COUNT(*) FROM replies WHERE author_id = pr.user_id),
		(SELECT COUNT(*) FROM likes l JOIN posts po ON po.id = l.post_id WHERE po.author_id = pr.user_id)
		FROM profiles pr WHERE `+where, arg).Scan(&p.UserID, &p.Nick, &p.CreatedAt, &p.Posts, &p.Replies, &p.Likes)
	p.IsMe = p.UserID == u.ID
	if p.IsMe {
		p.Name = u.Name
	}
	return p, err
}

func getMe(w http.ResponseWriter, r *http.Request, u user) {
	p, err := loadProfile(`user_id = ?`, u.ID, u)
	if err != nil {
		writeErr(w, 500, "profil tapılmadı")
		return
	}
	writeJSON(w, 200, p)
}

func updateMe(w http.ResponseWriter, r *http.Request, u user) {
	var in struct{ Nick string }
	if !readJSON(w, r, &in) {
		return
	}
	in.Nick = strings.TrimPrefix(strings.TrimSpace(in.Nick), "@")
	if !nickRe.MatchString(in.Nick) {
		writeErr(w, 400, "nick 3–30 simvol olmalıdır: hərf, rəqəm, _ və .")
		return
	}
	if _, err := db.Exec(`UPDATE profiles SET nick = ? WHERE user_id = ?`, in.Nick, u.ID); err != nil {
		if strings.Contains(err.Error(), "UNIQUE") {
			writeErr(w, 409, "bu nick artıq istifadə olunur")
			return
		}
		writeErr(w, 500, "db xətası")
		return
	}
	getMe(w, r, u)
}

func getUser(w http.ResponseWriter, r *http.Request, u user) {
	p, err := loadProfile(`nick = ?`, r.PathValue("nick"), u)
	if errors.Is(err, sql.ErrNoRows) {
		writeErr(w, 404, "istifadəçi tapılmadı")
		return
	} else if err != nil {
		writeErr(w, 500, "db xətası")
		return
	}
	writeJSON(w, 200, p)
}

// ---------- helpers ----------

func exists(q string, args ...any) bool {
	var one int
	return db.QueryRow(q, args...).Scan(&one) == nil
}

// nowFine: fixed-width, sub-second timestamp so "recently viewed" orders exactly.
func nowFine() string { return time.Now().UTC().Format("2006-01-02T15:04:05.000000000Z") }

func now() string { return time.Now().UTC().Format(time.RFC3339) }

func pathID(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		writeErr(w, 400, "yanlış id")
		return 0, false
	}
	return id, true
}

func readJSON(w http.ResponseWriter, r *http.Request, v any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 64<<10)
	if err := json.NewDecoder(r.Body).Decode(v); err != nil {
		writeErr(w, 400, "yanlış JSON")
		return false
	}
	return true
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(map[string]any{"success": code < 400, "data": v})
}

func writeErr(w http.ResponseWriter, code int, msg string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(map[string]any{"success": false, "error": msg})
}

// Same-origin in production (Caddy proxies /api/community); CORS only for
// the local Vite dev server.
func cors(next http.Handler) http.Handler {
	allowed := env("CORS_ORIGIN", "")
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if allowed != "" && r.Header.Get("Origin") == allowed {
			w.Header().Set("Access-Control-Allow-Origin", allowed)
			w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type")
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
			if r.Method == http.MethodOptions {
				w.WriteHeader(204)
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

// moveTopic renames an exact topic and rewrites "/old" lesson links in the
// post body and model answer (the lesson URL equals "/" + topic).
func moveTopic(oldT, newT string) (int64, error) {
	oldT, newT = strings.Trim(oldT, "/"), strings.Trim(newT, "/")
	if oldT == "" || newT == "" || len(newT) > 200 {
		return 0, fmt.Errorf("invalid topic")
	}
	res, err := db.Exec(`UPDATE posts SET topic = ?,
		body = REPLACE(body, '/' || ? || ')', '/' || ? || ')'),
		model_answer = REPLACE(REPLACE(model_answer, '/' || ? || ')', '/' || ? || ')'), '[/' || ? || ']', '[/' || ? || ']')
		WHERE topic = ?`, newT, oldT, newT, oldT, newT, oldT, newT, oldT)
	if err != nil {
		return 0, err
	}
	return res.RowsAffected()
}
