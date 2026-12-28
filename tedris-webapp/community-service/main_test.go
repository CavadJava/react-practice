package main

import (
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

func tok(uid, role string) string {
	p, _ := json.Marshal(map[string]string{"user_id": uid, "system_role": role})
	return "h." + base64.RawURLEncoding.EncodeToString(p) + ".s"
}

func setup(t *testing.T) http.Handler {
	fake := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.Contains(r.Header.Get("Authorization"), "bad") {
			w.WriteHeader(401)
			w.Write([]byte(`{"success":false}`))
			return
		}
		if strings.HasSuffix(r.URL.Path, "/access") {
			w.Write([]byte(`{"success":true,"data":{"access":"full"}}`))
			return
		}
		if strings.HasSuffix(r.URL.Path, "/grants/me") {
			// tokens whose user id starts with "sql" are granted only the SQL course
			c := decodeClaims(strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer "))
			if strings.HasPrefix(c.UserID, "sql") {
				w.Write([]byte(`{"success":true,"data":{"all":false,"paths":["oracle-sql-course"]}}`))
				return
			}
			if strings.HasPrefix(c.UserID, "none") {
				w.Write([]byte(`{"success":true,"data":{"all":false,"paths":[]}}`))
				return
			}
			w.Write([]byte(`{"success":true,"data":{"all":true,"paths":[]}}`))
			return
		}
		w.Write([]byte(`{"success":true,"data":{"name":"Ali","username":"Ali"}}`))
	}))
	t.Cleanup(fake.Close)
	identityURL = fake.URL
	cache = map[string]cached{}
	var err error
	db, err = sql.Open("sqlite", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	db.SetMaxOpenConns(1)
	if _, err = db.Exec(schema); err != nil {
		t.Fatal(err)
	}
	if err = migrate(); err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/community/posts", authed(listPosts))
	mux.HandleFunc("POST /api/community/posts", authed(createPost))
	mux.HandleFunc("GET /api/community/posts/{id}", authed(getPost))
	mux.HandleFunc("DELETE /api/community/posts/{id}", authed(deletePost))
	mux.HandleFunc("POST /api/community/posts/{id}/replies", authed(createReply))
	mux.HandleFunc("POST /api/community/posts/{id}/like", authed(toggleLike))
	mux.HandleFunc("PUT /api/community/posts/{id}", authed(editPost))
	mux.HandleFunc("PUT /api/community/replies/{id}", authed(editReply))
	mux.HandleFunc("DELETE /api/community/replies/{id}", authed(deleteReply))
	mux.HandleFunc("POST /api/community/posts/{id}/solve", authed(solvePost))
	mux.HandleFunc("GET /api/community/stats", authed(getStats))
	mux.HandleFunc("PUT /api/community/replies/{id}/review", authed(reviewReply))
	mux.HandleFunc("POST /api/community/posts/{id}/bookmark", authed(toggleBookmark))
	mux.HandleFunc("GET /api/community/me/activity", authed(getActivity))
	mux.HandleFunc("GET /api/community/me", authed(getMe))
	mux.HandleFunc("PUT /api/community/me", authed(updateMe))
	mux.HandleFunc("GET /api/community/users/{nick}", authed(getUser))
	return mux
}

func do(h http.Handler, method, path, token, body string) (int, map[string]any) {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	var out map[string]any
	json.Unmarshal(rec.Body.Bytes(), &out)
	return rec.Code, out
}

func TestFlow(t *testing.T) {
	h := setup(t)
	a, b, admin := tok("u1", "user"), tok("u2", "user"), tok("u3", "admin")
	if c, _ := do(h, "GET", "/api/community/posts", "", ""); c != 401 {
		t.Fatal("no token", c)
	}
	if c, _ := do(h, "GET", "/api/community/posts", "bad", ""); c != 401 {
		t.Fatal("bad token", c)
	}
	if c, _ := do(h, "POST", "/api/community/posts", a, `{"topic":"sql/m1","title":"","body":"x"}`); c != 400 {
		t.Fatal("empty title", c)
	}
	c, out := do(h, "POST", "/api/community/posts", a, `{"topic":"sql/m1/ders1","title":"Sual","body":"Necə?"}`)
	if c != 201 {
		t.Fatal("create", c, out)
	}
	if c, out = do(h, "GET", "/api/community/posts?topic=sql/m1", b, ""); c != 200 || len(items(out)) != 1 {
		t.Fatal("list by parent topic", out)
	}
	if _, out = do(h, "GET", "/api/community/posts?topic=sql/m", b, ""); len(items(out)) != 0 {
		t.Fatal("prefix must not match partial segment", out)
	}
	if c, _ = do(h, "POST", "/api/community/posts/1/replies", b, `{"body":"Belə"}`); c != 201 {
		t.Fatal("reply", c)
	}
	if _, out = do(h, "POST", "/api/community/posts/1/like", b, ""); out["data"].(map[string]any)["liked"] != true {
		t.Fatal("like", out)
	}
	_, out = do(h, "GET", "/api/community/posts/1", b, "")
	d := out["data"].(map[string]any)
	if d["reply_count"].(float64) != 1 || d["like_count"].(float64) != 1 || d["liked"] != true || d["can_delete"] != false || d["author_name"] != "Ali" {
		t.Fatal("detail", d)
	}
	if _, out = do(h, "POST", "/api/community/posts/1/like", b, ""); out["data"].(map[string]any)["liked"] != false {
		t.Fatal("unlike", out)
	}
	if c, _ = do(h, "DELETE", "/api/community/posts/1", b, ""); c != 403 {
		t.Fatal("non-owner delete", c)
	}
	if c, _ = do(h, "DELETE", "/api/community/posts/1", admin, ""); c != 204 {
		t.Fatal("admin delete", c)
	}
	if c, _ = do(h, "GET", "/api/community/posts/1", a, ""); c != 404 {
		t.Fatal("gone", c)
	}
}

func TestProfiles(t *testing.T) {
	h := setup(t)
	a, b := tok("u1", "user"), tok("u2", "user")
	_, out := do(h, "GET", "/api/community/me", a, "")
	if out["data"].(map[string]any)["nick"] != "ali" {
		t.Fatal("default nick", out)
	}
	_, out = do(h, "GET", "/api/community/me", b, "")
	if out["data"].(map[string]any)["nick"] != "ali1" {
		t.Fatal("dedupe nick", out)
	}
	if c, _ := do(h, "PUT", "/api/community/me", b, `{"nick":"ALI"}`); c != 409 {
		t.Fatal("taken (case-insensitive)", c)
	}
	if c, _ := do(h, "PUT", "/api/community/me", b, `{"nick":"a b"}`); c != 400 {
		t.Fatal("invalid", c)
	}
	if c, _ := do(h, "PUT", "/api/community/me", b, `{"nick":"@vali_99"}`); c != 200 {
		t.Fatal("rename", c)
	}
	do(h, "POST", "/api/community/posts", b, `{"topic":"x","title":"T","body":"B"}`)
	do(h, "POST", "/api/community/posts", a, `{"topic":"x","title":"T2","body":"B"}`)
	_, out = do(h, "GET", "/api/community/posts?author=u2", a, "")
	l := items(out)
	if len(l) != 1 || l[0].(map[string]any)["author_nick"] != "vali_99" {
		t.Fatal("author filter + nick", out)
	}
	c, out := do(h, "GET", "/api/community/users/vali_99", a, "")
	d := out["data"].(map[string]any)
	if c != 200 || d["post_count"].(float64) != 1 || d["is_me"] != false || d["name"] != nil {
		t.Fatal("public profile", out)
	}
}

func items(out map[string]any) []any { return out["data"].(map[string]any)["items"].([]any) }

func TestProFeatures(t *testing.T) {
	h := setup(t)
	a, b := tok("u1", "user"), tok("u2", "user")
	do(h, "POST", "/api/community/posts", a, `{"topic":"sql/d1","title":"JOIN sualı","body":"inner join nədir"}`)
	do(h, "POST", "/api/community/posts", a, `{"topic":"sql/d2","title":"Index","body":"100%_faiz"}`)
	do(h, "POST", "/api/community/posts", b, `{"topic":"go/d1","title":"Goroutine","body":"kanal"}`)
	do(h, "POST", "/api/community/posts/1/like", b, "")
	_, r := do(h, "POST", "/api/community/posts/1/replies", b, `{"body":"cavab"}`)
	rid := r["data"].(map[string]any)["id"].(float64)

	if _, o := do(h, "GET", "/api/community/posts?q=join", a, ""); len(items(o)) != 1 {
		t.Fatal("search", o)
	}
	if _, o := do(h, "GET", "/api/community/posts?q=100%25_", a, ""); len(items(o)) != 1 {
		t.Fatal("search escape", o)
	}
	if _, o := do(h, "GET", "/api/community/posts?q=0%25x", a, ""); len(items(o)) != 0 {
		t.Fatal("wildcard must be literal", o)
	}
	if _, o := do(h, "GET", "/api/community/posts?sort=top", a, ""); items(o)[0].(map[string]any)["id"].(float64) != 1 {
		t.Fatal("top", o)
	}
	if _, o := do(h, "GET", "/api/community/posts?sort=unanswered", a, ""); len(items(o)) != 2 {
		t.Fatal("unanswered", o)
	}
	_, o := do(h, "GET", "/api/community/posts?limit=2", a, "")
	if len(items(o)) != 2 || o["data"].(map[string]any)["has_more"] != true || o["data"].(map[string]any)["total"].(float64) != 3 {
		t.Fatal("paging", o)
	}
	if _, o = do(h, "GET", "/api/community/posts?limit=2&offset=2", a, ""); len(items(o)) != 1 || o["data"].(map[string]any)["has_more"] != false {
		t.Fatal("page 2", o)
	}

	if c, _ := do(h, "PUT", "/api/community/posts/1", b, `{"title":"x","body":"y"}`); c != 403 {
		t.Fatal("edit other", c)
	}
	if c, o := do(h, "PUT", "/api/community/posts/1", a, `{"title":"JOIN (yeni)","body":"y"}`); c != 200 || o["data"].(map[string]any)["edited_at"] == nil {
		t.Fatal("edit own", o)
	}
	if c, _ := do(h, "PUT", "/api/community/replies/1", a, `{"body":"z"}`); c != 403 {
		t.Fatal("edit others reply", c)
	}
	if c, _ := do(h, "PUT", "/api/community/replies/1", b, `{"body":"yeni cavab"}`); c != 200 {
		t.Fatal("edit own reply", c)
	}

	if c, _ := do(h, "POST", "/api/community/posts/1/solve", b, `{"reply_id":1}`); c != 403 {
		t.Fatal("solve by non-author", c)
	}
	if c, _ := do(h, "POST", "/api/community/posts/2/solve", a, `{"reply_id":1}`); c != 400 {
		t.Fatal("solve with foreign reply", c)
	}
	if c, _ := do(h, "POST", "/api/community/posts/1/solve", a, `{"reply_id":1}`); c != 200 {
		t.Fatal("solve", c)
	}
	_, o = do(h, "GET", "/api/community/posts/1", a, "")
	d := o["data"].(map[string]any)
	if d["solved_reply_id"].(float64) != rid || d["replies"].([]any)[0].(map[string]any)["accepted"] != true || d["replies"].([]any)[0].(map[string]any)["body"] != "yeni cavab" {
		t.Fatal("solved detail", d)
	}
	if _, o = do(h, "GET", "/api/community/posts?sort=solved", a, ""); len(items(o)) != 1 {
		t.Fatal("solved filter", o)
	}

	_, o = do(h, "GET", "/api/community/stats", a, "")
	st := o["data"].(map[string]any)
	top := st["top_contributors"].([]any)
	// u2: 1 post*2 + 1 reply*3 + accepted*10 = 15 ; u1: 2 posts*2 + 1 like = 5
	if st["posts"].(float64) != 3 || st["solved"].(float64) != 1 || top[0].(map[string]any)["score"].(float64) != 15 {
		t.Fatal("stats", st)
	}

	do(h, "DELETE", "/api/community/replies/1", b, "")
	_, o = do(h, "GET", "/api/community/posts/1", a, "")
	if _, has := o["data"].(map[string]any)["solved_reply_id"]; has {
		t.Fatal("deleting accepted reply clears solved", o)
	}
}

func TestActivity(t *testing.T) {
	h := setup(t)
	a, b := tok("u1", "user"), tok("u2", "user")
	do(h, "POST", "/api/community/posts", a, `{"topic":"t","title":"P1","body":"b"}`)
	do(h, "POST", "/api/community/posts", a, `{"topic":"t","title":"P2","body":"b"}`)
	do(h, "POST", "/api/community/posts", a, `{"topic":"t","title":"P3","body":"b"}`)
	do(h, "GET", "/api/community/posts/1", b, "")
	do(h, "GET", "/api/community/posts/3", b, "")
	do(h, "GET", "/api/community/posts/1", b, "") // re-view moves it to the top, count stays 1
	do(h, "GET", "/api/community/posts/1", a, "")
	do(h, "POST", "/api/community/posts/2/replies", b, `{"body":"x"}`)
	do(h, "POST", "/api/community/posts/2/like", b, "")
	if _, o := do(h, "POST", "/api/community/posts/3/bookmark", b, ""); o["data"].(map[string]any)["bookmarked"] != true {
		t.Fatal("bookmark", o)
	}

	ids := func(o map[string]any) (r []float64) {
		for _, p := range items(o) {
			r = append(r, p.(map[string]any)["id"].(float64))
		}
		return
	}
	_, o := do(h, "GET", "/api/community/posts?mine=viewed", b, "")
	if v := ids(o); len(v) != 2 || v[0] != 1 || v[1] != 3 {
		t.Fatal("viewed order", v)
	}
	if _, o = do(h, "GET", "/api/community/posts?mine=answered", b, ""); len(ids(o)) != 1 || ids(o)[0] != 2 {
		t.Fatal("answered", ids(o))
	}
	if _, o = do(h, "GET", "/api/community/posts?mine=liked", b, ""); len(ids(o)) != 1 {
		t.Fatal("liked")
	}
	_, o = do(h, "GET", "/api/community/posts?mine=saved", b, "")
	if len(ids(o)) != 1 || items(o)[0].(map[string]any)["bookmarked"] != true {
		t.Fatal("saved", o)
	}
	if _, o = do(h, "GET", "/api/community/posts?mine=asked", b, ""); len(ids(o)) != 0 {
		t.Fatal("asked b")
	}
	if _, o = do(h, "GET", "/api/community/posts?mine=asked", a, ""); len(ids(o)) != 3 {
		t.Fatal("asked a")
	}
	_, o = do(h, "GET", "/api/community/posts?sort=views", a, "")
	if p := items(o)[0].(map[string]any); p["id"].(float64) != 1 || p["view_count"].(float64) != 2 {
		t.Fatal("views sort/count", p)
	}
	_, o = do(h, "GET", "/api/community/me/activity", b, "")
	ac := o["data"].(map[string]any)
	if ac["viewed"].(float64) != 2 || ac["answered"].(float64) != 1 || ac["liked"].(float64) != 1 || ac["saved"].(float64) != 1 || ac["asked"].(float64) != 0 {
		t.Fatal("activity", ac)
	}
	do(h, "POST", "/api/community/posts/3/bookmark", b, "")
	if _, o = do(h, "GET", "/api/community/posts?mine=saved", b, ""); len(ids(o)) != 0 {
		t.Fatal("unbookmark")
	}
}

func TestAdminModeration(t *testing.T) {
	h := setup(t)
	a, admin := tok("u1", "user"), tok("u9", "admin")
	do(h, "POST", "/api/community/posts", a, `{"topic":"t","title":"Sual","body":"b"}`)
	do(h, "POST", "/api/community/posts/1/replies", a, `{"body":"r"}`)
	_, o := do(h, "GET", "/api/community/posts/1", admin, "")
	d := o["data"].(map[string]any)
	if d["can_edit"] != true || d["replies"].([]any)[0].(map[string]any)["can_edit"] != true {
		t.Fatal("admin flags", d)
	}
	if c, _ := do(h, "PUT", "/api/community/posts/1", admin, `{"title":"Düzəldildi","body":"b2"}`); c != 200 {
		t.Fatal("admin edit post", c)
	}
	if c, _ := do(h, "PUT", "/api/community/replies/1", admin, `{"body":"r2"}`); c != 200 {
		t.Fatal("admin edit reply", c)
	}
	_, o = do(h, "GET", "/api/community/posts/1", a, "")
	if o["data"].(map[string]any)["title"] != "Düzəldildi" || o["data"].(map[string]any)["author_id"] != "u1" {
		t.Fatal("edit kept author", o)
	}
	if c, _ := do(h, "DELETE", "/api/community/replies/1", admin, ""); c != 204 {
		t.Fatal("admin delete reply", c)
	}
	if c, _ := do(h, "DELETE", "/api/community/posts/1", admin, ""); c != 204 {
		t.Fatal("admin delete post", c)
	}
}

func TestInterview(t *testing.T) {
	h := setup(t)
	admin, c1, c2 := tok("adm", "admin"), tok("c1", "user"), tok("c2", "user")
	body := `{"kind":"interview","difficulty":"middle","topic":"algorithms","title":"Two Sum","body":"O(n) həll?","model_answer":"HashMap"}`
	if c, _ := do(h, "POST", "/api/community/posts", c1, body); c != 403 {
		t.Fatal("non-admin creates interview", c)
	}
	if c, _ := do(h, "POST", "/api/community/posts", admin, `{"kind":"interview","difficulty":"x","topic":"a","title":"t","body":"b"}`); c != 400 {
		t.Fatal("bad difficulty", c)
	}
	if c, _ := do(h, "POST", "/api/community/posts", admin, body); c != 201 {
		t.Fatal("admin creates", c)
	}
	do(h, "POST", "/api/community/posts", c1, `{"topic":"algorithms","title":"Adi sual","body":"b"}`)

	if _, o := do(h, "GET", "/api/community/posts", c1, ""); len(items(o)) != 1 || items(o)[0].(map[string]any)["kind"] != "question" {
		t.Fatal("default feed hides interview", o)
	}
	_, o := do(h, "GET", "/api/community/posts?kind=interview&difficulty=middle", c1, "")
	if len(items(o)) != 1 {
		t.Fatal("interview list", o)
	}
	if p := items(o)[0].(map[string]any); p["model_answer"] != nil || p["model_answer_hidden"] != true {
		t.Fatal("model hidden before answering", p)
	}
	if _, o = do(h, "GET", "/api/community/posts?kind=interview&difficulty=senior", c1, ""); len(items(o)) != 0 {
		t.Fatal("difficulty filter")
	}

	if c, _ := do(h, "POST", "/api/community/posts/1/replies", c1, `{"body":"HashMap ilə"}`); c != 201 {
		t.Fatal("c1 answers", c)
	}
	if c, _ := do(h, "POST", "/api/community/posts/1/replies", c1, `{"body":"ikinci"}`); c != 409 {
		t.Fatal("one answer per candidate", c)
	}
	do(h, "POST", "/api/community/posts/1/replies", c2, `{"body":"iki dövr"}`)

	_, o = do(h, "GET", "/api/community/posts/1", c1, "")
	d := o["data"].(map[string]any)
	if rs := d["replies"].([]any); len(rs) != 1 || rs[0].(map[string]any)["author_id"] != "c1" {
		t.Fatal("c1 sees only own answer", rs)
	}
	if d["model_answer"] != "HashMap" {
		t.Fatal("model visible after answering", d)
	}
	_, o = do(h, "GET", "/api/community/posts/1", c2, "")
	if rs := o["data"].(map[string]any)["replies"].([]any); len(rs) != 1 || rs[0].(map[string]any)["author_id"] != "c2" {
		t.Fatal("c2 sees only own", rs)
	}
	_, o = do(h, "GET", "/api/community/posts/1", admin, "")
	if rs := o["data"].(map[string]any)["replies"].([]any); len(rs) != 2 {
		t.Fatal("admin sees all", rs)
	}

	if c, _ := do(h, "PUT", "/api/community/replies/1/review", c2, `{"score":5}`); c != 403 {
		t.Fatal("non-admin review", c)
	}
	if c, _ := do(h, "PUT", "/api/community/replies/1/review", admin, `{"score":6}`); c != 400 {
		t.Fatal("score range", c)
	}
	if c, _ := do(h, "PUT", "/api/community/replies/1/review", admin, `{"score":4,"feedback":"Yaxşı, edge case-ləri unutmusan"}`); c != 200 {
		t.Fatal("review", c)
	}
	_, o = do(h, "GET", "/api/community/posts/1", c1, "")
	r := o["data"].(map[string]any)["replies"].([]any)[0].(map[string]any)
	if r["score"].(float64) != 4 || r["feedback"] == nil || r["can_edit"] != false || r["can_delete"] != false {
		t.Fatal("graded answer locked", r)
	}
	if c, _ := do(h, "PUT", "/api/community/replies/1", c1, `{"body":"dəyişdim"}`); c != 403 {
		t.Fatal("edit after review", c)
	}
	if c, _ := do(h, "PUT", "/api/community/replies/2", c2, `{"body":"dəyişdim"}`); c != 200 {
		t.Fatal("edit before review", c)
	}
	if c, _ := do(h, "POST", "/api/community/posts/1/solve", admin, `{"reply_id":1}`); c != 400 {
		t.Fatal("solve not for interview", c)
	}
	if c, _ := do(h, "PUT", "/api/community/posts/1", admin, `{"title":"Two Sum","body":"b","difficulty":"senior","model_answer":"yeni"}`); c != 200 {
		t.Fatal("admin edits interview", c)
	}
	if _, o = do(h, "GET", "/api/community/posts?kind=interview&mine=answered", c2, ""); len(items(o)) != 1 {
		t.Fatal("my interview answers", o)
	}
}

func TestImportInterviews(t *testing.T) {
	h := setup(t)
	f := t.TempDir() + "/iv.json"
	os.WriteFile(f, []byte(`[{"topic":"algorithms/interview/junior","title":"Big-O nədir?","body":"**Sual:** Big-O nədir?","difficulty":"junior","model_answer":"Cavab"},
	  {"topic":"algorithms/interview/senior","title":"LRU","body":"b","difficulty":"senior","model_answer":"m"}]`), 0o600)
	if n, s, err := importInterviews(f); err != nil || n != 2 || s != 0 {
		t.Fatal("import", n, s, err)
	}
	if n, s, err := importInterviews(f); err != nil || n != 0 || s != 2 {
		t.Fatal("re-import idempotent", n, s, err)
	}
	c1 := tok("c1", "user")
	_, o := do(h, "GET", "/api/community/posts?kind=interview&topic=algorithms", c1, "")
	if len(items(o)) != 2 {
		t.Fatal("listed", o)
	}
	p := items(o)[0].(map[string]any)
	if p["author_nick"] != "interviewer" || p["model_answer_hidden"] != true {
		t.Fatal("author/model hidden", p)
	}
	bad := t.TempDir() + "/bad.json"
	os.WriteFile(bad, []byte(`[{"topic":"t","title":"x","body":"b","difficulty":"expert"}]`), 0o600)
	if _, _, err := importInterviews(bad); err == nil {
		t.Fatal("bad difficulty must fail")
	}
}

func TestEmptyRepliesIsList(t *testing.T) {
	h := setup(t)
	a := tok("u1", "user")
	do(h, "POST", "/api/community/posts", a, `{"topic":"t","title":"Sual","body":"b"}`)
	_, o := do(h, "GET", "/api/community/posts/1", a, "")
	if r, ok := o["data"].(map[string]any)["replies"].([]any); !ok || len(r) != 0 {
		t.Fatal("replies must be []", o)
	}
}

func TestMoveTopic(t *testing.T) {
	h := setup(t)
	admin := tok("a1", "admin")
	do(h, "POST", "/api/community/posts", admin, `{"topic":"algorithms/praktika/lab-x","title":"T","body":"b","kind":"interview","difficulty":"junior","model_answer":"cavab\\n\\n📖 Dərs: [/algorithms/praktika/lab-x](/algorithms/praktika/lab-x)"}`)
	if n, err := moveTopic("algorithms/praktika/lab-x", "algorithms/praktika/junior/lab-x"); err != nil || n != 1 {
		t.Fatal(n, err)
	}
	_, o := do(h, "GET", "/api/community/posts/1", admin, "")
	d := o["data"].(map[string]any)
	if d["topic"] != "algorithms/praktika/junior/lab-x" || !strings.Contains(d["model_answer"].(string), "[/algorithms/praktika/junior/lab-x](/algorithms/praktika/junior/lab-x)") {
		t.Fatal(d["topic"], d["model_answer"])
	}
}

func TestLessonSort(t *testing.T) {
	h := setup(t)
	admin := tok("a1", "admin")
	for _, x := range [][2]string{{"c/02-b", "junior"}, {"c/01-a", "senior"}, {"c/01-a", "junior"}} {
		do(h, "POST", "/api/community/posts", admin, `{"topic":"`+x[0]+`","title":"Sual `+x[0]+` `+x[1]+`","body":"bbbbbbbbbbbbbbbb","kind":"interview","difficulty":"`+x[1]+`","model_answer":"m"}`)
	}
	_, o := do(h, "GET", "/api/community/posts?kind=interview&sort=lesson", admin, "")
	var got []string
	for _, it := range o["data"].(map[string]any)["items"].([]any) {
		p := it.(map[string]any)
		got = append(got, p["topic"].(string)+" "+p["difficulty"].(string))
	}
	if strings.Join(got, ",") != "c/01-a junior,c/01-a senior,c/02-b junior" {
		t.Fatal(got)
	}
}

func TestUnviewed(t *testing.T) {
	h := setup(t)
	admin, u := tok("a1", "admin"), tok("u1", "user")
	for _, x := range []string{"c/01-a", "c/02-b"} {
		do(h, "POST", "/api/community/posts", admin, `{"topic":"`+x+`","title":"Sual `+x+` junior","body":"bbbbbbbbbbbbbbbb","kind":"interview","difficulty":"junior","model_answer":"m"}`)
	}
	do(h, "GET", "/api/community/posts/1", u, "")
	_, o := do(h, "GET", "/api/community/posts?kind=interview&mine=unviewed&sort=lesson&limit=1", u, "")
	d := o["data"].(map[string]any)
	if d["total"].(float64) != 1 || d["items"].([]any)[0].(map[string]any)["topic"] != "c/02-b" {
		t.Fatal(d)
	}
	_, o = do(h, "GET", "/api/community/posts?kind=interview&mine=viewed&limit=1", u, "")
	if o["data"].(map[string]any)["total"].(float64) != 1 {
		t.Fatal(o)
	}
}

func TestCourseGrants(t *testing.T) {
	h := setup(t)
	admin, sqlU, none := tok("a1", "admin"), tok("sql1", "user"), tok("none1", "user")
	do(h, "POST", "/api/community/posts", admin, `{"topic":"oracle-sql-course/level 1/Basics+1","title":"SQL sualı burada","body":"bbbbbbbbbbbbbbbbbbbb"}`)
	do(h, "POST", "/api/community/posts", admin, `{"topic":"kafka/05-core-keywords/producer","title":"Kafka sualı burada","body":"bbbbbbbbbbbbbbbbbbbb"}`)
	count := func(tk string) float64 {
		_, o := do(h, "GET", "/api/community/posts", tk, "")
		return o["data"].(map[string]any)["total"].(float64)
	}
	if count(admin) != 2 || count(sqlU) != 1 || count(none) != 0 {
		t.Fatal("list filter:", count(admin), count(sqlU), count(none))
	}
	if c, _ := do(h, "GET", "/api/community/posts/2", sqlU, ""); c != 404 {
		t.Fatal("hidden post readable:", c)
	}
	if c, _ := do(h, "GET", "/api/community/posts/1", sqlU, ""); c != 200 {
		t.Fatal("granted post:", c)
	}
	if c, _ := do(h, "POST", "/api/community/posts/2/replies", sqlU, `{"body":"cavab"}`); c != 404 {
		t.Fatal("reply to hidden post:", c)
	}
	if c, _ := do(h, "POST", "/api/community/posts", sqlU, `{"topic":"kafka","title":"Kafka sualı verirəm","body":"bbbbbbbbbbbbbbbbbbbb"}`); c != 403 {
		t.Fatal("post into hidden course:", c)
	}
	if c, _ := do(h, "POST", "/api/community/posts", sqlU, `{"topic":"oracle-sql-course","title":"SQL sualı verirəm","body":"bbbbbbbbbbbbbbbbbbbb"}`); c != 201 {
		t.Fatal("post into granted course:", c)
	}
}
