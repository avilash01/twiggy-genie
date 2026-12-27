# Requirement status

| Requirement | Status |
|---|---|
| Next.js, React, TypeScript, Tailwind | Migrated and production build tested |
| FastAPI, Pydantic, SQLAlchemy | Migrated and tested |
| PostgreSQL and Alembic | Migrated, seeded and tested on local PostgreSQL |
| Original dataset | 120 restaurants and 3,000 dishes preserved |
| SQLite accounts, carts, orders, history | Local import verified; original file unchanged |
| JWT and bcrypt | Implemented and tested |
| Commerce, fees, checkout, tracking | Implemented and tested |
| MCP Streamable HTTP | Nine tools verified with an independent SDK client |
| Real LLM API integration | Implemented; provider-protocol fixture passes |
| Real external provider response | Pending an API key and live verification |
| Browser flow | Isolated Chrome ordering and MCP console test passes |
| Public deployment | Configuration prepared; hosting credentials and public verification pending |
| Ingredient verification | Source contains labels only, no complete ingredient or cross-contact data |

The prior Node implementation is preserved in Git history. Its standalone runtime was removed after migration to avoid maintaining two applications.
