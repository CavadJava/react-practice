# community-service

Questions (posts), replies and likes for interview.myteslahubs.com.
Go + SQLite (pure Go driver, no cgo). Tokens are validated by calling
platform-identity-service (`/products/{interview}/access` must be `full`),
cached for 2 minutes. Authors/admins can delete; admin = `system_role` admin/superadmin.

## Local
    CORS_ORIGIN=http://localhost:5173 go run .     # :8095, Vite proxies /api/community
    go test ./...

## Env
| var | default |
|---|---|
| ADDR | 127.0.0.1:8095 |
| DB_PATH | community.db |
| IDENTITY_BASE_URL | https://identity.myteslahubs.com |

## Server (one time)
    GOOS=linux GOARCH=amd64 go build -o community-service .
    scp community-service root@HOST:/opt/community/

/etc/systemd/system/community.service:

    [Service]
    ExecStart=/opt/community/community-service
    Environment=DB_PATH=/opt/community/community.db
    Environment=ADDR=127.0.0.1:8195
    Environment=IDENTITY_BASE_URL=http://127.0.0.1:8097
    Restart=always
    [Install]
    WantedBy=multi-user.target

Caddy, inside the interview.myteslahubs.com block (before the static file handler):

    handle /api/community/* {
        reverse_proxy 127.0.0.1:8195   # prod port (8095 is taken on the server)
    }
