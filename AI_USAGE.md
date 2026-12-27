# AI usage

Codex assisted with the original implementation and the migration to Next.js, FastAPI, PostgreSQL and JWT authentication. It also assisted with tests, UI work and documentation.

At runtime Genie uses the configured OpenAI-compatible API for constraint extraction and streamed function calling. It sends the user's request and recent account chat history to that provider. The backend validates tool actions and never gives Genie a place_order tool.

The automated end-to-end test uses a test-only provider-protocol fixture with real MCP and PostgreSQL. No external provider key was available during migration verification. A real provider response and hosted deployment remain unverified.
