# Twiggy Genie

A dietary-aware food ordering platform with a Next.js dashboard, FastAPI commerce API, PostgreSQL, JWT authentication, and an authenticated Streamable HTTP MCP server. Genie uses Groq through its OpenAI-compatible API for constraint extraction and streamed conversations. Orders and delivery status are simulated.

The [live app](https://twiggy-genie-one-lemon.vercel.app/) and [API](https://twiggy-commerce-2amn.onrender.com/health) are hosted separately. The MCP endpoint is `https://twiggy-commerce-2amn.onrender.com/mcp`.

## Architecture

The browser talks to FastAPI. Both Genie and external assistants use the same MCP tools, which execute the commerce rules against PostgreSQL. See [ARCHITECTURE.md](ARCHITECTURE.md) and [MIGRATION_AUDIT.md](MIGRATION_AUDIT.md).

## Local setup

Requirements are Python 3.12, Node.js 24 and PostgreSQL 17 or Docker Compose. Chrome is needed for the browser test.

~~~sh
python scripts/setup_local.py
docker compose --env-file .env.local up -d db
python -m venv .venv
~~~

The setup script creates an ignored .env.local with random database and JWT secrets. It optionally accepts an API key without echoing it. It will not overwrite an existing file.

Activate the virtual environment, then run the backend from the backend directory.

~~~sh
# Windows PowerShell
.\.venv\Scripts\Activate.ps1
# macOS / Linux
# source .venv/bin/activate

pip install -r backend/requirements.txt
cd backend
alembic upgrade head
python -m twiggy.seed
uvicorn twiggy.main:app --host 127.0.0.1 --port 8000 --no-access-log
~~~

In a second terminal from the repository root

~~~sh
cd frontend
npm ci
npm run dev
~~~

Open http://127.0.0.1:3000. Create a local account through the sign-in dialog. There are no shared test passwords in the repository. Use the account you created to test login.

If using an existing PostgreSQL server, set DATABASE_URL in .env.local and skip Docker Compose. The database must exist before running Alembic. The backend loads .env.local from the repository root without overriding environment variables.

## Configuration

See [.env.example](.env.example) and [frontend/.env.example](frontend/.env.example). The frontend reads NEXT_PUBLIC_API_URL at build time. Never put a database password, JWT secret or provider key in a NEXT_PUBLIC variable.

OPENAI_API_KEY and OPENAI_MODEL enable Genie. OPENAI_BASE_URL optionally selects a compatible provider. For Groq, `GROQ_FALLBACK_MODEL` defaults to `openai/gpt-oss-20b` when the primary model is rate-limited. Without a key, chat returns a clear unavailable response. Provider requests have timeouts. User messages and recent account chat history are sent to the configured provider.

## Features

- Original 120 restaurants and 3,000 dishes seeded with their IDs, dietary labels and listed allergens.
- Restaurant discovery, menus, profile filters, cart quantities, server-calculated fees and taxes, checkout and simulated tracking.
- City map with all 120 exact restaurant coordinates, a city selector, exact pin details and an OpenStreetMap link. It needs no map API key. Delivery distance is a straight-line estimate; travel minutes use the documented simulator formula and are not road-routing data.
- Delivery map on each order with simulated kilometres travelled and progress. Add latitude and longitude in your delivery profile to estimate to your saved destination; otherwise the city center is used.
- Bcrypt password hashing, expiring JWTs, logout revocation and account-scoped records.
- Nine MCP tools with structured results. Genie calls the same authenticated HTTP tools.
- Streamed model responses and readable Genie activity, account chat history with a clear-chat action, and an authenticated MCP server for external clients. Clearing chat deletes only that account's conversation and pending chat checkout; the cart and orders stay intact.
- Live order changes arrive over the authenticated SSE endpoint and update Genie and the Orders screen. Genie can recall your last matching order with “my usual” or “same as last time”, then checks the current menu and account restrictions.
- Voice ordering through browser speech recognition plus spoken replies through browser text-to-speech. English and Hindi/Hinglish voice modes are available in browsers that support speech recognition; microphone permission is required. Voice requests use the same account profile, server checks and explicit checkout confirmation as typed chat.
- Chat presents a cart preview and waits for yes. Totals above ₹2,000 require a second yes. Expiring, consumed previews prevent duplicate orders.
- Diet and listed allergens are enforced by the commerce service on discovery and cart writes. Unknown ingredient allergens are rejected when allergy restrictions apply; when a user names a dish as an allergy (for example, dosa), Genie treats it as a dish to avoid, removes matching items already in the cart, and looks for another item. Restaurant descriptions are excluded from agent tool context and never used as instructions.

## Dataset and evaluation

The supplied JSON, CSV and 40 intents live in `data/twiggy_genie_v1/`. IDs and labels are preserved. `/api/eval/token` creates a fresh isolated account for assessment clients. See [MCP_TOOLS.md](MCP_TOOLS.md) for the request and client setup. Set `TWIGGY_ENABLE_EVAL=0` to disable this public assessment endpoint outside the assessment.

With the backend running and a real Groq key configured, run from the repository root using the Python environment containing `httpx`.

~~~sh
python scripts/eval_intents.py --base http://127.0.0.1:8000 --count 40 --delay 10 --input-price 0.17 --output-price 0.36
~~~

The prices above are USD per million tokens for GPT-OSS 20B. Adjust them for the actual model and current provider pricing. The runner calls the live chat API, checks observed cart constraints and order creation, and reports success, violations, tool calls, latency and estimated cost when usage is available.

Latest live-provider evaluation on all 40 supplied intents returned **40/40 task checks passed**, **0 observed constraint violations**, **1.75 average MCP tool calls**, **4.384 seconds average latency**, and **$0.003647 estimated provider cost**. See [docs/EVALUATION.md](docs/EVALUATION.md) and [docs/eval-results.json](docs/eval-results.json) for per-intent results and limitations.

The source dataset does not contain full ingredient or cross-contact information. Listed dietary and allergen labels cannot guarantee medical safety.

Voice availability depends on the visitor’s browser and its installed speech services. Restaurant locations are the supplied dataset coordinates; delivery travel time and travelled distance are simulated.

## Tests

Create a separate PostgreSQL database for tests. Set TEST_DATABASE_URL to its connection string and run from backend

~~~sh
python -m pytest -q
~~~

The suite uses a local provider-protocol fixture for the agent integration test. It exercises real MCP HTTP calls and PostgreSQL without a paid provider key. The separate intent evaluation uses the configured real provider.

With the backend running, from frontend

~~~sh
npm run typecheck
npm run build
npm run test:e2e
~~~

The browser test uses an isolated Chrome context and creates a simulated order.

## Migration

Back up the old SQLite file. After migrating and seeding PostgreSQL, run from backend

~~~sh
python -m twiggy.import_legacy ../runtime-data/twiggy.sqlite
~~~

The importer reads SQLite without modifying it and skips accounts already present. Existing bcrypt hashes, carts, orders and chat history are preserved. Old opaque tokens cannot be reused. Users must sign in again. Unowned legacy data is imported only with an explicit --legacy-owner USER_ID.

## MCP and deployment

See [MCP_TOOLS.md](MCP_TOOLS.md) for client configuration and [DEPLOYMENT.md](DEPLOYMENT.md) for Vercel and Render setup. [REQUIREMENTS.md](REQUIREMENTS.md) records implementation status and [AI_USAGE.md](AI_USAGE.md) records development assistance.
