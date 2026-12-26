# Twiggy Genie

A local food-discovery and ordering prototype built from the supplied Twiggy dataset. Browse restaurants, set dietary preferences, chat with Genie, review a cart and follow a simulated delivery.

## Run locally

Install Node.js 24 or newer, then run from this directory.

```sh
npm ci
npm start
```

Open `http://127.0.0.1:3000`. No model API key is required. The server listens on the local machine. Set the `PORT` environment variable to change the port.

Optional settings are listed in [`.env.example`](.env.example). The app reads environment variables from the process. Set them in your shell before running `npm start`.

## Feature status

| Feature | Status |
|---|---|
| Restaurant discovery, menus, cart and simulated orders | Local implementation |
| Dietary filters and order previews | Local implementation |
| MCP tools | Local SDK integration tested |
| Streaming chat, order updates and voice controls | Local implementation |
| Account signup, login and per-user MCP access | Pending |
| Test logins and evaluation token endpoint | Unavailable |
| Public live deployment | Pending |

There are no test logins in the current build. See [AI_USAGE.md](AI_USAGE.md) for the development assistance log.

## Features

- Responsive restaurant discovery with cuisine, rating, vegetarian and delivery-time filters.
- Original illustrated food artwork, menu browsing, a live cart and order review.
- Delivery profiles with city, address, diet, allergens and default budget.
- Scripted Genie conversation with quantity changes, lower-spice swaps, cart previews and confirmation.
- Dietary and allergen filtering in the commerce layer, closed-restaurant checks and a second confirmation for totals above ₹2,000.
- Simulated order progression and cancellation before dispatch.
- An official SDK Streamable HTTP endpoint at `/mcp` with eight tools and typed input and output schemas.
- Live order updates in chat, repeat orders via “my usual”, and optional browser voice input and read-aloud.

## Verification

```sh
npm test
node evaluate.js
```

The test suite includes an official MCP SDK client connecting to the local HTTP endpoint and completing an order. Run it with the local server's port available to the test process.

The evaluator runs all 40 supplied intents against the scripted agent and writes `eval-results.json`. The recorded run achieved 35/40 successes, zero observed constraint violations and 2.25 average tool calls. There is no model usage cost. Timing varies by machine. These figures describe the local harness.

The five failed cases are IDs 5, 15, 20, 29 and 34. The requested dish or dessert is unavailable under the current city and dietary constraints. Genie offers a priced alternative in four of these cases and asks for a change in the remaining case. The harness keeps these separate from fulfilled requests and records the responses in `eval-results.json`.

## Scope and deployment status

This is a single-profile local prototype. Profiles, carts and orders persist in `runtime-data/twiggy.sqlite`. Set `TWIGGY_DATA_DIR` to choose another directory. Enter optional latitude and longitude in the delivery profile for a location-specific ETA. Without them, ETA uses the city center. Address text is not geocoded. Genie uses deterministic language rules, without an external LLM.

The required sign-up, login, per-user bearer tokens and `/api/eval/token` endpoint are not implemented. The local `/mcp` endpoint has been verified with the official SDK client. This project is not ready for public deployment or the requested authenticated evaluation.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the components and remaining work.
The draft application description is in [SUBMISSION.md](SUBMISSION.md).
See [DEPLOYMENT.md](DEPLOYMENT.md) for the current hosting requirements and outstanding submission checks.
See [MCP_TOOLS.md](MCP_TOOLS.md) for the local tool contract.
