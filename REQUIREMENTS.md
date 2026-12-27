# Requirement status

| Area | Implementation |
| --- | --- |
| M1 Auth and profiles | Bcrypt, expiring JWTs, account-scoped profiles, carts and orders. Evaluation tokens create isolated accounts. |
| M2 Commerce | Catalog filters, distance-based estimated delivery, menu availability, closed-restaurant checks and simulated order stages. Coordinates can be supplied in the profile. City centers are used when coordinates are absent. |
| M3 MCP | Authenticated Streamable HTTP at `/mcp`, eight required tools plus `update_cart_item`, typed results and expiring, single-use checkout previews. |
| M4 Genie | Groq constraint extraction, bounded MCP searches, cart edits and less-spicy swaps. Chat previews require yes before ordering and a second yes above ₹2,000. |
| M5 Guardrails | Diet and listed allergens checked by commerce code. Agent checks request constraints and budget. Descriptions are removed from MCP responses. |
| M6 Evals | Real-provider runner for the supplied intents. See `docs/EVALUATION.md` and `docs/eval-results.json` for results and limitations. |
| G1–G3 | SSE chat and tool traces, order history and status events. The orders page also polls for updates. |
| Engineering | PostgreSQL migrations, automated tests, GitHub Actions, deployment and MCP documentation. |

The dataset provides listed labels only. It cannot establish ingredient completeness or cross-contact safety. Voice ordering, Hinglish-specific handling and shared group orders are not implemented.
