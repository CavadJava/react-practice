package auth

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"
)

// Identity is a thin client for platform-identity-service (identity.myteslahubs.com/api/v1),
// the Teslahubs-wide account service also used by auto-parts.
type Identity struct {
	BaseURL   string // e.g. https://identity.myteslahubs.com/api/v1
	ProductID string // masinbaz.az product: 9e4c6215-9ea7-4f7f-9147-f608769d43e2
	http      *http.Client
}

func NewIdentity(baseURL, productID string) *Identity {
	return &Identity{BaseURL: strings.TrimRight(baseURL, "/"), ProductID: productID, http: &http.Client{Timeout: 10 * time.Second}}
}

// ErrTokenRejected: identity service says the token is forged/expired.
var ErrTokenRejected = errors.New("identity: token rejected")

type IdentityUser struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	Username   string `json:"username"`
	Email      string `json:"email"`
	Phone      string `json:"phone"`
	SystemRole string `json:"system_role"`
}

// jwtUserID reads the user_id claim WITHOUT verifying the signature. That is safe only because
// the result is used to ask the identity service about that user WITH the same token — the
// service's own 401 on a bad token is the real trust check (see FetchUser).
func jwtUserID(token string) (string, error) {
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		return "", errors.New("malformed token")
	}
	raw, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return "", err
	}
	var c struct {
		UserID string `json:"user_id"`
	}
	if err := json.Unmarshal(raw, &c); err != nil || c.UserID == "" {
		return "", errors.New("token has no user_id")
	}
	return c.UserID, nil
}

func (i *Identity) get(ctx context.Context, token, path string, out any) (int, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, i.BaseURL+path, nil)
	if err != nil {
		return 0, err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	res, err := i.http.Do(req)
	if err != nil {
		return 0, err
	}
	defer res.Body.Close()
	if res.StatusCode == http.StatusOK && out != nil {
		if err := json.NewDecoder(res.Body).Decode(out); err != nil {
			return res.StatusCode, err
		}
	}
	return res.StatusCode, nil
}

// Verify validates the token with the identity service and returns the account behind it.
func (i *Identity) Verify(ctx context.Context, token string) (*IdentityUser, error) {
	uid, err := jwtUserID(token)
	if err != nil {
		return nil, ErrTokenRejected
	}
	var body struct {
		Success bool         `json:"success"`
		Data    IdentityUser `json:"data"`
	}
	code, err := i.get(ctx, token, "/users/"+uid, &body)
	if err != nil {
		return nil, err
	}
	switch {
	case code == http.StatusUnauthorized || code == http.StatusForbidden:
		return nil, ErrTokenRejected
	case code != http.StatusOK || !body.Success || body.Data.ID == "":
		return nil, fmt.Errorf("identity: unexpected status %d", code)
	}
	return &body.Data, nil
}

// HasAccess: is the account subscribed ("full") to masinbaz.az? Fail-closed on any error.
func (i *Identity) HasAccess(ctx context.Context, token string) bool {
	var body struct {
		Success bool `json:"success"`
		Data    struct {
			Access string `json:"access"`
		} `json:"data"`
	}
	code, err := i.get(ctx, token, "/products/"+i.ProductID+"/access", &body)
	return err == nil && code == http.StatusOK && body.Success && strings.EqualFold(body.Data.Access, "full")
}

// ---- auto-subscribe: an existing Teslahubs account that is not yet subscribed to masinbaz.az ----
// Signing in with such an account subscribes it to the product (same result as signing up on our site).
// Needs a service account in identity that manages the masinbaz.az product (product admin or superadmin):
// IDENTITY_SERVICE_USER / IDENTITY_SERVICE_PASSWORD. Without it the old behaviour stays (403 "abunə deyil").

// ServiceUser / ServicePassword are set from env in main.
var ServiceUser, ServicePassword string

func (i *Identity) post(ctx context.Context, token, path string, in, out any) (int, error) {
	b, _ := json.Marshal(in)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, i.BaseURL+path, strings.NewReader(string(b)))
	if err != nil {
		return 0, err
	}
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	res, err := i.http.Do(req)
	if err != nil {
		return 0, err
	}
	defer res.Body.Close()
	if out != nil {
		_ = json.NewDecoder(res.Body).Decode(out)
	}
	return res.StatusCode, nil
}

// Subscribe subscribes identity user uid to the masinbaz.az product using the service account.
func (i *Identity) Subscribe(ctx context.Context, uid string) error {
	if ServiceUser == "" || ServicePassword == "" {
		return errors.New("identity service account not configured")
	}
	var login struct {
		Success bool `json:"success"`
		Data    struct {
			Token string `json:"token"`
		} `json:"data"`
	}
	code, err := i.post(ctx, "", "/auth/login", map[string]string{"identifier": ServiceUser, "password": ServicePassword}, &login)
	if err != nil || code != http.StatusOK || login.Data.Token == "" {
		return fmt.Errorf("identity service login: status %d, err %v", code, err)
	}
	code, err = i.post(ctx, login.Data.Token, "/users/"+uid+"/products/"+i.ProductID+"/subscribe",
		map[string]any{"subscripted": true, "renewed": true, "notes": "masinbaz.az: avtomatik abunə (ilk giriş)"}, nil)
	if err != nil || code != http.StatusOK {
		return fmt.Errorf("identity subscribe: status %d, err %v", code, err)
	}
	return nil
}
