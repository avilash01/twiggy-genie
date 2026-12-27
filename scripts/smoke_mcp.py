"""Exercise a running API with a new account and a simulated order."""
import argparse
import asyncio
import secrets

import httpx
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client


async def run(base):
    async with httpx.AsyncClient(base_url=base, timeout=30) as http:
        response = await http.post("/api/auth/register", json={
            "email": f"smoke-{secrets.token_hex(12)}@example.com",
            "password": secrets.token_urlsafe(32),
        })
        response.raise_for_status()
        http.headers["Authorization"] = "Bearer " + response.json()["token"]
        async with streamable_http_client(base.rstrip("/") + "/mcp", http_client=http) as (read, write, _):
            async with ClientSession(read, write) as session:
                await session.initialize()
                tools = await session.list_tools()
                assert len(tools.tools) == 9, "Unexpected tool count"

                async def call(name, args=None):
                    result = await session.call_tool(name, args or {})
                    if result.isError:
                        raise RuntimeError(f"MCP tool failed: {name}")
                    print(f"PASS {name}")
                    return result.structuredContent["result"]

                restaurants = await call("search_restaurants")
                menu = await call("get_menu", {"restaurant_id": restaurants[0]["id"]})
                dish = next(d for d in menu["dishes"] if d["available"])
                await call("add_to_cart", {"dish_id": dish["id"]})
                await call("view_cart")
                await call("update_cart_item", {"dish_id": dish["id"], "quantity": 2})
                preview = await call("preview_order")
                response = await http.post("/api/checkout/confirm", json={
                    "confirmation_id": preview["confirmation_id"], "confirmed": True,
                    "extra_confirmation": True,
                })
                response.raise_for_status()
                order = await call("place_order", {"confirmation_id": preview["confirmation_id"], "extra_confirmation": True})
                await call("track_order", {"order_id": order["id"]})
                await call("cancel_order", {"order_id": order["id"]})


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", default="http://127.0.0.1:8000")
    asyncio.run(run(parser.parse_args().base))
