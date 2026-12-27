# MCP connection

The local endpoint is http://127.0.0.1:8000/mcp. Use Streamable HTTP and an Authorization: Bearer header with the JWT returned by POST /api/auth/login or /api/auth/register. Keep the token private. The server is stateless at the transport level and scopes each call to the authenticated account.

| Tool | Arguments |
|---|---|
| search_restaurants | optional cuisine, max_price, rating, max_eta, veg, open_only, dish_query, restaurant_name |
| get_menu | restaurant_id |
| add_to_cart | dish_id, optional quantity |
| view_cart | none |
| update_cart_item | dish_id, quantity, optional replacement_dish_id, with zero removing the item |
| preview_order | none |
| place_order | confirmation_id, optional extra_confirmation |
| track_order | order_id |
| cancel_order | order_id |

Use tools/list to inspect the exact input and output schemas. The result is returned in structuredContent.result. The original eight names remain available, plus update_cart_item.

## Evaluation tokens

POST JSON to `/api/eval/token` on the backend. The response contains a fresh account's `token`. Send it in the `Authorization: Bearer <token>` header on every `/mcp` request. For example, use this request body.

~~~json
{"diet":"jain","allergens":["peanut"],"city":"Mumbai","budget":500}
~~~

The endpoint is enabled by default for the assessment. Set `TWIGGY_ENABLE_EVAL=0` to disable it outside evaluation deployments. Token creation is rate-limited and each token owns a separate cart and order history. Keep tokens private.

## Checkout

Call preview_order, show the complete total to the user and obtain explicit confirmation. Then call place_order with the preview's confirmation_id. Set extra_confirmation=true only after a second confirmation for totals above ₹2,000. The MCP place_order call records the client's explicit confirmation and consumes the preview atomically. Previews expire after five minutes and are invalidated by cart changes. The REST web checkout uses `/api/checkout/confirm` before its place action. Genie presents a preview and waits for a chat reply of yes.

`update_cart_item` also accepts `replacement_dish_id` to atomically swap the selected item. The replacement must be available and satisfy the profile's diet and allergen constraints.

## VS Code

~~~json
{
  "inputs": [
    {"type":"promptString","id":"twiggy-token","description":"Twiggy bearer token","password":true}
  ],
  "servers": {
    "twiggy": {
      "type":"http",
      "url":"http://127.0.0.1:8000/mcp",
      "headers":{"Authorization":"Bearer ${input:twiggy-token}"}
    }
  }
}
~~~

For a hosted service, replace the URL with its HTTPS endpoint. The interactive console in the web app uses the same endpoint.
