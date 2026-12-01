package kub

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strings"
	"sync"
	"time"

	"golang.org/x/net/html"
)

// Item is one search result from a listing source, reduced to a short card.
type Item struct {
	ID        string   `json:"id"`
	URL       string   `json:"url"`
	Image     string   `json:"image,omitempty"`
	Price     int      `json:"price"`
	Currency  string   `json:"currency"`
	Deal      string   `json:"deal"`
	Category  string   `json:"category"`
	Rooms     string   `json:"rooms,omitempty"`
	Area      string   `json:"area,omitempty"`
	Floor     string   `json:"floor,omitempty"`
	Location  []string `json:"location"`
	Excerpt   string   `json:"excerpt,omitempty"`
	Date      string   `json:"date,omitempty"`
	Vip       bool     `json:"vip"`
	Owner     string   `json:"owner,omitempty"`
	Documents string   `json:"documents,omitempty"`
}

type Result struct {
	Items    []Item `json:"items"`
	Total    int    `json:"total"`
	Page     int    `json:"page"`
	Pages    int    `json:"pages"`
	Source   string `json:"-"`
	CachedAt string `json:"cachedAt"`
}

// Client fetches listing-source pages with an in-memory cache and a minimum
// interval between upstream requests, so we never hammer the site.
type Client struct {
	HTTP     *http.Client
	TTL      time.Duration
	Interval time.Duration

	mu    sync.Mutex
	cache map[string]cached
	links map[string]string // listing id -> original URL, for /go redirects
	imgs  map[string]string // listing id -> original image URL, for /img proxy
	final map[string]string // listing id -> resolved original source URL
	last  time.Time
}

type cached struct {
	res Result
	at  time.Time
}

func NewClient() *Client {
	return &Client{
		HTTP:     &http.Client{Timeout: 12 * time.Second},
		TTL:      5 * time.Minute,
		Interval: 700 * time.Millisecond,
		cache:    map[string]cached{},
		links:    map[string]string{},
		imgs:     map[string]string{},
		final:    map[string]string{},
	}
}

// --- small DOM helpers ---

func hasClass(n *html.Node, c string) bool {
	for _, a := range n.Attr {
		if a.Key == "class" {
			for _, f := range strings.Fields(a.Val) {
				if f == c {
					return true
				}
			}
		}
	}
	return false
}

func attr(n *html.Node, k string) string {
	for _, a := range n.Attr {
		if a.Key == k {
			return a.Val
		}
	}
	return ""
}

func find(n *html.Node, class string) *html.Node {
	if n == nil {
		return nil
	}
	for c := n.FirstChild; c != nil; c = c.NextSibling {
		if c.Type == html.ElementNode && hasClass(c, class) {
			return c
		}
		if r := find(c, class); r != nil {
			return r
		}
	}
	return nil
}

func findTag(n *html.Node, tag string) *html.Node {
	if n == nil {
		return nil
	}
	for c := n.FirstChild; c != nil; c = c.NextSibling {
		if c.Type == html.ElementNode && c.Data == tag {
			return c
		}
		if r := findTag(c, tag); r != nil {
			return r
		}
	}
	return nil
}

func forEach(n *html.Node, fn func(*html.Node)) {
	for c := n.FirstChild; c != nil; c = c.NextSibling {
		if c.Type == html.ElementNode {
			fn(c)
			forEach(c, fn)
		}
	}
}

func text(n *html.Node) string {
	var b strings.Builder
	var f func(*html.Node)
	f = func(n *html.Node) {
		if n.Type == html.TextNode {
			b.WriteString(n.Data)
			b.WriteByte(' ')
		}
		if n.Type == html.ElementNode && (n.Data == "script" || n.Data == "style") {
			return
		}
		for c := n.FirstChild; c != nil; c = c.NextSibling {
			f(c)
		}
	}
	f(n)
	return b.String()
}

var spaceRe = regexp.MustCompile(`\s+`)

func clean(s string) string {
	return strings.TrimSpace(spaceRe.ReplaceAllString(strings.ReplaceAll(s, " ", " "), " "))
}

func excerpt(s string, n int) string {
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	return strings.TrimSpace(string(r[:n])) + "…"
}

// Image streams a listing's photo through our server (max 8 MB, images only).
func (c *Client) Image(ctx context.Context, id string, w http.ResponseWriter) error {
	c.mu.Lock()
	u, ok := c.imgs[id]
	c.mu.Unlock()
	if !ok {
		return errors.New("not found")
	}
	req, _ := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	req.Header.Set("User-Agent", BotUA)
	resp, err := c.HTTP.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	ct := resp.Header.Get("Content-Type")
	if resp.StatusCode != http.StatusOK || !strings.HasPrefix(ct, "image/") {
		return fmt.Errorf("upstream image status %d (%s)", resp.StatusCode, ct)
	}
	w.Header().Set("Content-Type", ct)
	w.Header().Set("Cache-Control", "public, max-age=86400")
	_, err = io.Copy(w, io.LimitReader(resp.Body, 8<<20))
	return err
}

// Resolve returns the original listing URL for an id seen in a recent search.
func (c *Client) Resolve(_ context.Context, id string) (string, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if u, ok := c.final[id]; ok {
		return u, true
	}
	u, ok := c.links[id]
	return u, ok
}

// remember stores original link/image URLs and replaces them with our own
// masked /api/go and /api/img paths. direct=true means the link already is
// the final source page (no intermediate page to resolve). Caller holds c.mu.
func (c *Client) remember(res *Result, direct bool) {
	if len(c.links) > 20000 {
		c.links = map[string]string{}
		c.imgs = map[string]string{}
		c.final = map[string]string{}
	}
	for i := range res.Items {
		it := &res.Items[i]
		c.links[it.ID] = it.URL
		if direct {
			c.final[it.ID] = it.URL
		}
		it.URL = "/api/go/" + it.ID
		if it.Image != "" {
			c.imgs[it.ID] = it.Image
			it.Image = "/api/img/" + it.ID
		}
	}
}
