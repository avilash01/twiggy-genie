# Migration audit

| Requirement | Existing implementation | Migration |
|---|---|---|
| Responsive frontend | Static HTML, CSS and browser JavaScript, working | Port branding, assets and flows to Next.js/TypeScript/Tailwind |
| Commerce | Node functions and REST routes, working | Port discovery, pricing, cart, checkout and tracking to FastAPI |
| Database | SQLite JSON snapshots and in-memory sessions | Normalize in PostgreSQL with Alembic; preserve legacy data for explicit import |
| Dataset | Original 120 restaurants and 3,000 dishes | Seed original IDs and labels; no ingredient details supplied |
| Authentication | bcrypt and opaque bearer tokens | JWT with expiry, password hashing and account ownership |
| MCP | Official JavaScript SDK, nine tools at /mcp | Official Python SDK, same tool names and structured results |
| Genie | Local parser and optional LangChain constraint extraction | Real provider function calls, streaming and authenticated MCP tool execution |
| Safety | Label filtering, estimates, preview confirmation | Retain server-side enforcement and atomic checkout |
| Deployment | Loopback-only, no public URL | Vercel frontend and Render-compatible API/database configuration |
| Verification | Node tests and SDK integration tests | Add Python, frontend and end-to-end checks |

The old Node implementation is preserved in Git history at `4c3768f`. The SQLite source is retained for a read-only import. The source dataset has dietary and allergen labels but no verified ingredient or cross-contact records. Do not infer ingredients. Historical data requires an explicit import, and existing opaque tokens must be replaced by JWT login.
