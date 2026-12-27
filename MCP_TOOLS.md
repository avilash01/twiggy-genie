# MCP connection

The local endpoint is http://127.0.0.1:8000/mcp. Use Streamable HTTP and an Authorization: Bearer header with the JWT returned by POST /api/auth/login or /api/auth/register. Keep the token private. The server is stateless at the transport level and scopes each call to the authenticated account.

| Tool | Arguments |
|---|---|
| search_restaurants | optional cuisine, max_price, rating, max_eta, veg, open_only |
| get_menu | restaurant_id |
| add_to_cart | dish_id, optional quantity |
| view_cart | none |
| update_cart_item | dish_id, quantity, with zero removing the item |
| preview_order | none |
| place_order | confirmation_id, optional extra_confirmation |
| track_order | order_id |
| cancel_order | order_id |

Use tools/list to inspect the exact input and output schemas. The result is returned in structuredContent.result. The original eight names remain available, plus update_cart_item.

## Checkout

Call preview_order, show the complete total to the user and obtain explicit confirmation. Then POST /api/checkout/confirm with confirmation_id, confirmed=true and extra_confirmation=true if the total exceeds ₹2,000. Only then call place_order. Previews expire after five minutes and are invalidated by cart changes. The web UI performs this sequence after the user confirms.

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
