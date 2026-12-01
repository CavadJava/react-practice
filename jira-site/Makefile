.PHONY: dev backend frontend build run test
backend:
	cd backend && go run .
frontend:
	npm run dev
dev:
	$(MAKE) -j2 backend frontend
build:
	npm run build && cd backend && go build -o ../bin/jira .
run: build
	cd backend && ../bin/jira
test:
	npm test && cd backend && go vet ./...
