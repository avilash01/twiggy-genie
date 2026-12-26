# Deployment handoff

## Current state

The repository contains a working local prototype. The MCP SDK integration is tested against a local HTTP client. There is no public deployment URL yet.

## Runtime requirements

- Node.js 24 or newer
- Dependencies installed with `npm ci`
- Persistent storage for the SQLite file in `TWIGGY_DATA_DIR`
- A process manager that runs `npm start` and keeps the application running

The current build stores one shared profile and is intended for local use. A qualified developer must complete the account and per-user MCP requirements before making it available as a public service.

## Before submitting

1. Complete the missing account, per-user MCP and evaluation-token features listed in the README.
2. Deploy the completed service to a host with durable storage.
3. Verify restaurant discovery, chat, cart review and order tracking from a fresh browser session.
4. Verify the required MCP tools and test-token flow with an external client.
5. Record the actual live URL in the submission form and keep the service available through January 31.

The repository link is already in [SUBMISSION.md](SUBMISSION.md). The live link remains pending.
