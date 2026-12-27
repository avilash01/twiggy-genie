# Architecture

```mermaid
flowchart LR
  Web[Browser] --> API[Authenticated REST]
  External[External MCP client] --> MCP[Streamable HTTP /mcp]
  API --> Session[User-scoped session]
  MCP --> Session
  Session --> Genie[Genie]
  Genie --> Planner[Optional LangChain planner]
  Genie --> Bridge[SDK in-memory MCP client]
  Bridge --> Tools[Shared MCP tool definitions]
  MCP --> Tools
  Tools --> Commerce[Commerce rules]
  Commerce --> Dataset[Supplied JSON dataset]
  Session --> SQLite[SQLite]
```

## Components

`server.js` implements commerce, pricing, validation and simulated order status. `routes.js` handles authenticated REST and HTTP MCP requests. `mcp.js` defines strict tool schemas. `mcp-bridge.js` connects Genie to those same definitions using the official SDK. `agent.js` coordinates discovery, cart edits and confirmation. `llm.js` optionally extracts structured constraints through LangChain.

## Authentication and data

Registration hashes passwords with bcrypt. Login issues a random bearer token whose SHA-256 digest and expiry are stored in SQLite. Every protected request resolves the token to a user ID. Sessions, previews and orders are scoped to that user. Preview IDs expire after five minutes and are invalidated by cart changes or a successful checkout.

| Table | Contents |
|---|---|
| users | ID, email, password hash |
| tokens | Token digest, user ID, expiry |
| profiles | User ID and delivery preferences |
| carts | User ID and cart snapshot |
| user_orders | User ID, order ID and order snapshot |
| chat_messages | User ID, role, text and timestamp |
| local_state, orders | Preserved legacy data |

Restaurants and dishes are read from the supplied JSON files. The dataset supplies categorical dietary and allergen labels, without full ingredients or cross-contact verification. Restaurant descriptions are untrusted data and are not passed to the model.

## Tool and checkout flow

Genie extracts constraints locally or through the optional model, searches through MCP, retrieves menus and adds a suitable dish through MCP. The UI receives real tool progress and the final structured results. A preview records the current server-calculated cart and total. Explicit confirmation triggers placement, which revalidates the cart and consumes the preview. The demo charges ₹29 delivery and 5% tax on food.

## Trade-offs

The app retains Node.js, SQLite and browser JavaScript from the existing project. It does not implement the requested Next.js, FastAPI, PostgreSQL or JWT stack. Tokens are opaque and revocable. Sessions are cached in one process, so multiple replicas require transactional shared state and concurrency controls. The model is optional and only receives user text for constraint extraction. Status and delivery estimates are simulated.

Legacy tables are preserved and never automatically assigned to a new account. Back up SQLite before migrating any legacy data.
