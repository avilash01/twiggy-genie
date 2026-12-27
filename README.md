# Twiggy Genie

Twiggy is a dietary-aware food ordering application with a responsive web interface, an authenticated Streamable HTTP MCP server and a conversational assistant. Orders and delivery statuses are simulated. The supplied dataset contains 120 restaurants and 3,000 dishes in six cities.

## Run locally

Use Node.js 24 or newer.

```sh
npm ci
npm start
```

Open http://127.0.0.1:3000 and create an account. Choose a password of at least 12 characters and at most 72 UTF-8 bytes. There are no shared test credentials. Register a local test account rather than committing credentials.

Explore restaurants, open Genie chat, or use **Open MCP console** to call tools directly. The chat and cart are scoped to the signed-in account. Review the cart before confirming an order.

## Stack and architecture

The existing application uses Node.js, SQLite, browser JavaScript and CSS, bcrypt, the official MCP SDK and optional LangChain. See [ARCHITECTURE.md](ARCHITECTURE.md) and [MCP_TOOLS.md](MCP_TOOLS.md).

Genie uses the same MCP tool schemas and implementation as external clients, through an in-process SDK transport. The HTTP MCP endpoint is http://127.0.0.1:3000/mcp. An external client must send a bearer token obtained from login or registration.

## Configuration

Set variables in the server environment. The example file is a reference and is not automatically loaded.

| Variable | Purpose |
|---|---|
| `PORT` | Local HTTP port, default 3000 |
| `TWIGGY_DATA_DIR` | Persistent SQLite directory, default runtime-data |
| `TWIGGY_ENABLE_EVAL` | Set to 1 only for controlled evaluation-token creation |
| `TWIGGY_LLM_MODEL` | Optional OpenAI-compatible model name |
| `OPENAI_API_KEY` | Required only when the model is configured |
| `OPENAI_BASE_URL` | Optional OpenAI-compatible provider base URL |

Without a model, Genie uses local constraint parsing. With a model, LangChain extracts structured constraints from the user's message. The provider receives that message. The server validates and executes commerce operations and retains explicit confirmation control. Provider errors leave the cart unchanged. Set secrets outside the repository.

## Verification

```sh
npm test
npm run eval
npm audit
```

Tests cover account isolation, token expiry, MCP connectivity, checkout, pricing, conversation and a local provider fixture. Evaluation runs all 40 supplied intents through MCP and writes measured results to `eval-results.json`. These checks do not establish the availability of an external model or deployment.

## Data and safety

The original JSON and CSV files remain in `data/twiggy_genie_v1`. The application uses dataset dietary and allergen labels. The dataset does not provide ingredient verification or cross-contact guarantees. Unknown metadata is rejected for allergen-sensitive matching. Do not use this demo as a medical safety guarantee.

The demonstration pricing policy adds ₹29 delivery and 5% tax on the food subtotal. An empty cart has no fees. Prices and totals are computed by the server, and changing a cart invalidates its checkout preview.

Passwords are bcrypt-hashed. Tokens are random, expire after 24 hours and are stored only as hashes. The browser keeps its token in session storage. SQLite also stores per-user chat history. Legacy data is preserved separately.

## Deployment and feature status

This build binds to loopback. See [DEPLOYMENT.md](DEPLOYMENT.md) before considering hosting. The requested Next.js, FastAPI, PostgreSQL and JWT stack is not implemented in this retained Node.js/SQLite application. Remote hosting, real-provider validation and incognito deployment checks remain pending. [REQUIREMENTS.md](REQUIREMENTS.md) tracks the gaps. [AI_USAGE.md](AI_USAGE.md) records development assistance.
