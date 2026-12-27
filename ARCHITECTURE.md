# Architecture

~~~mermaid
flowchart LR
  Browser[Next.js / React / TypeScript] --> API[FastAPI REST]
  Assistant[External MCP client] --> MCP[Streamable HTTP MCP]
  API --> Genie[Genie streaming agent]
  Genie --> LLM[OpenAI-compatible provider]
  Genie --> MCP
  MCP --> Commerce[Commerce service]
  API --> Commerce
  Commerce --> DB[(PostgreSQL)]
  API --> Auth[JWT validation]
  MCP --> Auth
~~~

## Components

The Next.js frontend uses TypeScript, Tailwind CSS and the migrated Twiggy visual assets. It retrieves all restaurant, cart and order data from FastAPI. FastAPI validates requests with Pydantic. SQLAlchemy manages PostgreSQL transactions. Alembic owns schema changes.

The Python MCP SDK exposes /mcp using stateless Streamable HTTP. Every request validates a bearer JWT and establishes a request-scoped principal. Tool schemas and REST actions share commerce functions. MCP result schemas expose structured result objects.

Genie extracts constraints through the configured provider, then streams model tool calls. It calls the actual MCP endpoint with the user's bearer token. It checks retrieved menu labels, estimated delivery, spice and the server-calculated cart total before adding. A chat preview is stored separately and only an explicit yes can place it. Totals above ₹2,000 require a second yes. Genie cannot cancel orders. Restaurant descriptions are excluded from MCP results to reduce exposure to injected instructions. Provider errors stop the workflow and the UI asks the user to review the cart.

## Data model

- users owns profiles, carts, previews, orders and chat_messages.
- restaurants owns menu_items.
- menu_items joins allergens, dietary_tags and ingredients through association tables. No ingredients are fabricated when absent from the source.
- carts owns cart_items, keyed by user and menu item.
- orders owns order_items and order_status_history. Order item snapshots preserve historical prices.
- previews records the user, cart snapshot, expiry, approval and consumption state.

The seed preserves supplied IDs and labels. PostgreSQL row locks serialize cart changes and checkout. REST checkout requires the confirmation endpoint. A direct MCP place_order call records client confirmation of the preview. Genie requires an explicit yes to its stored preview. A unique preview reference prevents duplicate orders. Changes invalidate previews.

## Authentication

Registration hashes passwords with bcrypt. Login issues a 24-hour HS256 JWT with issuer, audience, expiry, token version and unique ID. Every protected request validates the signature and version. Logout increments the version, revoking all account tokens. Browser tokens live in session storage. Use HTTPS in production.

## API

REST routes include /api/auth/register, /api/auth/login, /api/auth/logout, /api/bootstrap, /api/profile, /api/search, /api/menu, /api/cart, /api/cart/update, /api/action, /api/checkout/confirm, /api/orders, /api/events, /api/chat and /api/chat/history. The assessment endpoint /api/eval/token creates an isolated user and can be disabled with `TWIGGY_ENABLE_EVAL=0`. /health checks database connectivity.

## Trade-offs

The dataset contains labels rather than complete ingredients or cross-contact assurances. Delivery estimates, fees and status progression are simulated. The status simulator advances on reads. Rate limiting is process-local and should move to a shared gateway for multiple replicas. Provider calls incur costs and send chat history to the configured provider. Browser session storage requires strong XSS protection.
