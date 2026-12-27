package main

import (
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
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
