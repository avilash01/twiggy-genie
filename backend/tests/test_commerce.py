import pytest
from twiggy.agent import Constraints, suitable, guard_constraints
from types import SimpleNamespace

def test_auth_and_isolation(client,accounts):
    a,b,email,password=accounts
    assert client.get("/api/bootstrap").status_code==401
    assert client.get("/api/bootstrap",headers={"Authorization":"Bearer invalid"}).status_code==401
    assert client.post("/api/auth/login",json={"email":email,"password":password}).status_code==200
    assert client.post("/api/auth/login",json={"email":email,"password":"incorrect"}).status_code==401
    assert client.post("/api/action",headers=a,json={"name":"add_to_cart","args":{"dish_id":"D0001"}}).status_code==200
    assert client.get("/api/bootstrap",headers=b).json()["cart"]["items"]==[]
    preview=client.post("/api/action",headers=a,json={"name":"preview_order","args":{}}).json()
    args={"confirmation_id":preview["confirmation_id"]}
    assert client.post("/api/action",headers=b,json={"name":"place_order","args":args}).status_code==400
    assert client.post("/api/action",headers=a,json={"name":"place_order","args":args}).status_code==400
    assert client.post("/api/checkout/confirm",headers=b,json={**args,"confirmed":True}).status_code==400
    assert client.post("/api/checkout/confirm",headers=a,json={**args,"confirmed":True}).status_code==200
    order=client.post("/api/action",headers=a,json={"name":"place_order","args":args})
    assert order.status_code==200,order.text
    assert client.post("/api/action",headers=a,json={"name":"place_order","args":args}).status_code==400
    oid=order.json()["id"]
    assert client.post("/api/action",headers=b,json={"name":"track_order","args":{"order_id":oid}}).status_code==404
    assert client.get("/api/orders",headers=b).json()==[]
    assert client.post("/api/auth/logout",headers=a).status_code==200
    assert client.get("/api/bootstrap",headers=a).status_code==401

def test_discovery_filters_cart_and_status(client,accounts):
    a,_,_,_=accounts
    boot=client.get("/api/bootstrap",headers=a).json()
    assert boot["restaurants"] and all(r["city"]==boot["profile"]["city"] for r in boot["restaurants"])
    assert len(boot["map_restaurants"])==120
    assert all(isinstance(r["lat"],float) and isinstance(r["lng"],float) for r in boot["map_restaurants"])
    menu=client.get("/api/menu",params={"id":"R001"},headers=a).json()
    assert menu["dishes"][0]["id"]=="D0001"
    dish=menu["dishes"][0]
    assert dish["distance_km"]>0 and dish["travel_minutes"]>=5
    assert dish["eta"]==dish["prep_minutes"]+dish["travel_minutes"]
    filtered=client.get("/api/search",params={"rating":4.5,"max_price":500,"max_eta":60,"veg":True},headers=a).json()
    assert all(r["rating"]>=4.5 and r["min_eta"]<=60 and r["matching"]==r["veg_matching"] for r in filtered)
    p={**boot["profile"],"allergens":["peanut"],"diet":"veg"}
    assert client.post("/api/profile",headers=a,json=p).status_code==200
    dishes=client.get("/api/menu",params={"id":"R001"},headers=a).json()["dishes"]
    assert all(d["veg_type"]=="veg" and "peanut" not in d["allergens"] for d in dishes if d["available"])
    c=client.post("/api/action",headers=a,json={"name":"add_to_cart","args":{"dish_id":"D0001","quantity":2}}).json()
    assert c["subtotal"]==686 and c["delivery_fee"]==29 and c["tax"]==34.3 and c["total"]==749.3
    c=client.post("/api/cart/update",headers=a,json={"id":"D0001","quantity":0}).json()
    assert c["total"]==0

def test_mcp_auth_and_tools(client,accounts):
    a,b,_,_=accounts
    headers={**a,"Accept":"application/json, text/event-stream","MCP-Protocol-Version":"2025-03-26"}
    def rpc(method,params,headers=headers):
        return client.post("/mcp",headers=headers,json={"jsonrpc":"2.0","id":1,"method":method,"params":params})
    assert rpc("tools/list",{},{}).status_code==401
    assert rpc("initialize",{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"test","version":"1"}}).status_code==200
    names={t["name"] for t in rpc("tools/list",{}).json()["result"]["tools"]}
    assert names=={"search_restaurants","get_menu","add_to_cart","view_cart","update_cart_item","preview_order","place_order","track_order","cancel_order"}
    def call(name,args):
        r=rpc("tools/call",{"name":name,"arguments":args}).json()["result"]
        assert not r.get("isError"),r
        return r["structuredContent"]["result"]
    assert call("search_restaurants",{})
    menu=call("get_menu",{"restaurant_id":"R001"})
    assert menu["dishes"] and "description" not in menu["restaurant"]
    call("add_to_cart",{"dish_id":"D0001"})
    assert call("view_cart",{})["items"][0]["id"]=="D0001"
    call("update_cart_item",{"dish_id":"D0001","quantity":2})
    p=call("preview_order",{})
    assert client.post("/api/checkout/confirm",headers=a,json={"confirmation_id":p["confirmation_id"],"confirmed":True}).status_code==200
    o=call("place_order",{"confirmation_id":p["confirmation_id"]})
    assert call("track_order",{"order_id":o["id"]})["id"]==o["id"]
    assert call("cancel_order",{"order_id":o["id"]})["status"]=="CANCELLED"
    other=rpc("tools/call",{"name":"track_order","arguments":{"order_id":o["id"]}},{**headers,**b}).json()["result"]
    assert other.get("isError")

def test_eval_token_and_direct_mcp_checkout(client,monkeypatch):
    monkeypatch.delenv("TWIGGY_ENABLE_EVAL",raising=False)
    profile={"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}
    tokens=[client.post("/api/eval/token",json=profile).json()["token"] for _ in range(2)]
    headers={"Authorization":"Bearer "+tokens[0],"Accept":"application/json, text/event-stream","MCP-Protocol-Version":"2025-03-26"}
    def call(name,args):
        return client.post("/mcp",headers=headers,json={"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":name,"arguments":args}}).json()["result"]
    menu=call("get_menu",{"restaurant_id":"R001"})["structuredContent"]["result"]
    dish=next(d for d in menu["dishes"] if d["available"])
    assert not call("add_to_cart",{"dish_id":dish["id"]}).get("isError")
    preview=call("preview_order",{})["structuredContent"]["result"]
    assert call("place_order",{"confirmation_id":"invalid"}).get("isError")
    assert not call("place_order",{"confirmation_id":preview["confirmation_id"]}).get("isError")
    assert call("place_order",{"confirmation_id":preview["confirmation_id"]}).get("isError")
    assert client.get("/api/orders",headers={"Authorization":"Bearer "+tokens[1]}).json()==[]

def test_large_and_expired_mcp_previews(client,accounts):
    from datetime import timedelta
    from twiggy.db import session_factory
    from twiggy.models import Preview,now,Restaurant
    from sqlalchemy import select
    a,_,_,_=accounts
    headers={**a,"Accept":"application/json, text/event-stream","MCP-Protocol-Version":"2025-03-26"}
    def call(name,args):
        return client.post("/mcp",headers=headers,json={"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":name,"arguments":args}}).json()["result"]
    with session_factory()() as db:
        closed=db.scalar(select(Restaurant).where(Restaurant.is_open==False))
        closed_id=closed.id
    menu=call("get_menu",{"restaurant_id":closed_id})["structuredContent"]["result"]
    assert call("add_to_cart",{"dish_id":menu["dishes"][0]["id"]}).get("isError")
    call("add_to_cart",{"dish_id":"D0001","quantity":10})
    preview=call("preview_order",{} )["structuredContent"]["result"]
    assert preview["requires_extra_confirmation"]
    assert call("place_order",{"confirmation_id":preview["confirmation_id"]}).get("isError")
    with session_factory()() as db, db.begin():
        db.get(Preview,preview["confirmation_id"]).expires=now()-timedelta(seconds=1)
    assert call("place_order",{"confirmation_id":preview["confirmation_id"],"extra_confirmation":True}).get("isError")

def test_genie_constraints():
    plan=Constraints(diet="veg",allergens=["peanut"],unknown_allergen=False,max_total=300,max_minutes=30,spicy=True)
    profile=SimpleNamespace(diet="veg",allergens=[])
    item={"available":True,"veg_type":"veg","allergens":[],"allergen_known":True,"eta":25,"spice_level":4}
    assert suitable(item,plan,profile)
    assert not suitable({**item,"allergen_known":False},plan,profile)
    assert not suitable({**item,"allergens":["peanut"]},plan,profile)
    assert not suitable({**item,"eta":31},plan,profile)
    assert not suitable({**item,"veg_type":"nonveg"},plan,profile)

def test_named_dish_allergy_is_avoided_but_unknown_ingredient_is_not_guessed():
    from twiggy.agent import guard_constraints
    plan=Constraints(diet=None,allergens=[],unknown_allergen=False,spicy=False)
    plan=guard_constraints(plan,"I have an allergy of dosa so don't add it")
    assert plan.avoid_terms==["dosa"]
    assert not plan.unknown_allergen
    plan=guard_constraints(Constraints(diet=None,allergens=[],unknown_allergen=False,spicy=False),
                           "I am allergic to sesame")
    assert plan.unknown_allergen

def test_expired_token_and_constraint_guard(client,accounts):
    import jwt
    from datetime import datetime, timedelta, timezone
    from twiggy.config import jwt_secret
    a,_,_,_=accounts
    claims=jwt.decode(a["Authorization"].split()[1],options={"verify_signature":False})
    claims["exp"]=datetime.now(timezone.utc)-timedelta(seconds=1)
    expired=jwt.encode(claims,jwt_secret(),algorithm="HS256")
    assert client.get("/api/bootstrap",headers={"Authorization":"Bearer "+expired}).status_code==401
    plan=Constraints(diet=None,allergens=[],unknown_allergen=False,spicy=False)
    plan=guard_constraints(plan,"Spicy vegetarian under ₹300 in 30 minutes, no peanuts")
    assert plan.diet=="veg" and plan.max_total==300 and plan.max_minutes==30
    assert "peanut" in plan.allergens and plan.spicy
    plan=guard_constraints(plan,"without sesame")
    assert plan.unknown_allergen
