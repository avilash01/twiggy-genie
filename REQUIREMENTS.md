# Implementation checklist

The supplied brief and `data/twiggy_genie_v1/README.md` define the requirements. Original dataset IDs and facts are preserved.

| Area | Status |
|---|---|
| Commerce | Discovery, menus, cart edits, fee breakdown, checkout, tracking and cancellation implemented. Duplicate previews are consumed on checkout. |
| MCP | Original eight tools preserved. A ninth tool updates or removes cart items. Genie uses the same SDK tool definitions as HTTP clients. |
| Genie | Local parser and optional LangChain constraint planner implemented. Tool progress and results are visible in the UI. Real provider verification requires credentials. |
| Safety | Server validates dietary labels, listed allergens, budget and ETA. Unknown restrictions are rejected. Full ingredients and cross-contact data are unavailable. |
| UI | Responsive browser interface, expanded Genie view, account-scoped history, cart totals and MCP console. Browser-level incognito verification remains pending. |
| Accounts | Bcrypt, expiring opaque bearer tokens and SQLite account isolation. |
| Validation | Automated tests, official MCP client checks and a local provider fixture pass. Evaluation results are in `eval-results.json`. |
| Stack | Existing Node.js, SQLite and browser UI retained per earlier project constraints. Next.js, FastAPI, PostgreSQL and JWT remain differences from the new brief. |
| Deployment | Local-only listener. Hosted deployment, provider credentials and incognito verification remain pending. |
