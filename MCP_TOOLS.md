# Local MCP tools

The local Streamable HTTP endpoint is `http://127.0.0.1:3000/mcp`. The official SDK integration test in `mcp.test.js` connects a client and exercises all eight tools.

| Tool | Arguments | Result |
|---|---|---|
| `search_restaurants` | Optional `cuisine`, `max_price`, `rating`, `max_eta`, `veg`, `open_only` | Matching restaurants |
| `get_menu` | `restaurant_id` | Restaurant and dishes with availability and ETA |
| `add_to_cart` | `dish_id`, optional `quantity` | Updated cart and total |
| `view_cart` | None | Cart and total |
| `preview_order` | None | Cart, confirmation ID and extra-confirmation flag |
| `place_order` | `confirmation_id`, optional `extra_confirmation` | Order and current status |
| `track_order` | `order_id` | Current order status |
| `cancel_order` | `order_id` | Cancelled order when cancellation is available |

Use `npm test` to run the local client integration test. The SDK exposes the full input and output schemas through `tools/list`.

The current endpoint uses the single local profile. Per-user access and the requested evaluation-token endpoint are not implemented.
