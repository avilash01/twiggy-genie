# Authenticated MCP tools

The local Streamable HTTP endpoint is `http://127.0.0.1:3000/mcp`. The official SDK integration test in `mcp.test.js` connects a client. The original eight tools remain available, with `update_cart_item` added for quantity changes and removal.

| Tool | Arguments | Result |
|---|---|---|
| `search_restaurants` | Optional `cuisine`, `max_price`, `rating`, `max_eta`, `veg`, `open_only` | Matching restaurants |
| `get_menu` | `restaurant_id` | Restaurant and dishes with availability and ETA |
| `add_to_cart` | `dish_id`, optional `quantity` | Updated cart and total |
| `view_cart` | None | Cart and total |
| `update_cart_item` | `dish_id`, `quantity` (0 removes) | Updated cart and total |
| `preview_order` | None | Cart, confirmation ID and extra-confirmation flag |
| `place_order` | `confirmation_id`, optional `extra_confirmation` | Order and current status |
| `track_order` | `order_id` | Current order status |
| `cancel_order` | `order_id` | Cancelled order when cancellation is available |

Use `npm test` to run the local client integration test. The SDK exposes the full input and output schemas through `tools/list`.

## Try the live console

Sign in to the web app and select **Open MCP console** in the side panel. The console initializes a connection to `/mcp`, lists the server's tools and runs real tool calls using the current account. Inspect the input schema and edit the JSON arguments before selecting **Run tool**.

For a complete flow, run `search_restaurants`, then `get_menu`, `add_to_cart`, `view_cart` and `preview_order`. Use the returned confirmation ID for `place_order`, then run `track_order` or `cancel_order`. The console fills IDs from earlier calls where possible. Orders are simulated.

## Connect an external MCP client

Use Streamable HTTP with the URL `http://127.0.0.1:3000/mcp` and an `Authorization: Bearer <token>` header. Obtain the token from the JSON response of `POST /api/auth/login` or `POST /api/auth/register`, using your own account. Keep it private and use the client's secret prompt or secret storage. Tokens expire after 24 hours.

For example, VS Code's `.vscode/mcp.json` can prompt for the token without storing it in the repository.

```json
{
  "inputs": [
    { "type": "promptString", "id": "twiggy-token", "description": "Twiggy bearer token", "password": true }
  ],
  "servers": {
    "twiggy-genie": {
      "type": "http",
      "url": "http://127.0.0.1:3000/mcp",
      "headers": { "Authorization": "Bearer ${input:twiggy-token}" }
    }
  }
}
```

The client must run on the same computer as the loopback server. Remote access requires a separately secured HTTPS deployment.

Send `Authorization: Bearer <token>` on every MCP request. Obtain a token from `/api/auth/register` or `/api/auth/login`. Each request runs against the token owner's profile, cart and orders. Tokens expire after 24 hours and can be revoked through `/api/auth/logout`.

For controlled evaluation only, set `TWIGGY_ENABLE_EVAL=1` to enable `/api/eval/token`. It creates an isolated account from the supplied profile. Keep this endpoint disabled in normal deployments.
