# Deployment handoff

The server binds to loopback and has no public deployment URL. Run `npm test` before deploying.

## Hosting prerequisites

- Node.js 24 or newer and `npm ci`
- A persistent writable disk for `TWIGGY_DATA_DIR`
- One application process per SQLite database
- HTTPS termination and a reverse proxy configured for streaming responses
- Restricted access to evaluation token creation, backups and operational logs

The current listener is loopback-only. Configure the production listener and trusted proxy deliberately for the chosen host after reviewing the authentication tests. Keep `TWIGGY_ENABLE_EVAL` unset unless a controlled evaluator needs it.

Verify registration, login, cross-account isolation, all nine MCP tools and order tracking over HTTPS from a fresh client. Never log authorization headers or request bodies containing passwords.

Keep the service available through the submission deadline requirements. Record the verified live URL in [SUBMISSION.md](SUBMISSION.md).
