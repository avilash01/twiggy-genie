import math
from datetime import timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
from fastapi import HTTPException
from sqlalchemy import select, delete
from sqlalchemy.orm import selectinload, joinedload
from .models import *

CENT = Decimal("0.01")
CENTERS = {"Bengaluru":(12.9716,77.5946),"Mumbai":(19.076,72.8777),"Delhi":(28.6139,77.209),"Hyderabad":(17.385,78.4867),"Chennai":(13.0827,80.2707),"Pune":(18.5204,73.8567)}
def fail(message, code=400): raise HTTPException(code, message)
def profile(db, user): return db.get(Profile, user)
def allowed(item, p):
    if item.veg_type not in ("veg","egg","nonveg"): return False
    if p.allergens and not item.allergen_known: return False
    if set(p.allergens) & {a.id for a in item.allergens}: return False
    return p.diet == "nonveg" or (p.diet == "veg" and item.veg_type == "veg") or (p.diet == "jain" and item.veg_type == "veg" and item.jain_friendly) or (p.diet == "eggetarian" and item.veg_type != "nonveg")
def route_distance(r,p):
    lat,lng = (p.lat,p.lng) if p.lat is not None else CENTERS.get(p.city,CENTERS["Bengaluru"])
    rad=math.radians
    a=math.sin(rad(lat-r.lat)/2)**2+math.cos(rad(r.lat))*math.cos(rad(lat))*math.sin(rad(lng-r.lng)/2)**2
    return 6371*2*math.asin(min(1,math.sqrt(a))),lat,lng
def eta(item,p):
    r=item.restaurant
    distance,_,_=route_distance(r,p)
    return item.prep_minutes + math.ceil(distance*3+5)
def restaurant_json(r):
    return {k:getattr(r,k) for k in ("id","name","city","cuisine","description","lat","lng","rating","open_hours","is_open","price_band")}
def item_json(i,p):
    distance,destination_lat,destination_lng=route_distance(i.restaurant,p)
    travel_minutes=math.ceil(distance*3+5)
    return {"id":i.id,"restaurant_id":i.restaurant_id,"name":i.name,"veg_type":i.veg_type,
            "jain_friendly":i.jain_friendly,"spice_level":i.spice_level,"allergens":[a.id for a in i.allergens],
            "price":float(i.price),"prep_minutes":i.prep_minutes,"rating":i.rating,
            "allergen_known":i.allergen_known,
            "available":i.available and i.restaurant.is_open and i.restaurant.city==p.city and allowed(i,p),"eta":i.prep_minutes+travel_minutes,
            "distance_km":round(distance,1),"travel_minutes":travel_minutes,
            "restaurant_lat":i.restaurant.lat,"restaurant_lng":i.restaurant.lng,
            "destination_lat":destination_lat,"destination_lng":destination_lng,"destination_exact":p.lat is not None}
def search(db,p, cuisine=None,max_price=None,rating=None,max_eta=None,veg=None,open_only=None,dish_query=None,restaurant_name=None):
    rows=db.scalars(select(Restaurant).where(Restaurant.city==p.city)).all()
    items_by_restaurant={r.id:[] for r in rows}
    query=(select(MenuItem).join(Restaurant).where(Restaurant.city==p.city)
           .options(selectinload(MenuItem.allergens),joinedload(MenuItem.restaurant)))
    for item in db.scalars(query): items_by_restaurant[item.restaurant_id].append(item)
    result=[]
    for r in rows:
        if cuisine and cuisine.lower() not in r.cuisine.lower(): continue
        if restaurant_name and restaurant_name.lower() not in r.name.lower(): continue
        if rating and r.rating<rating or open_only and not r.is_open: continue
        items=items_by_restaurant[r.id]
        terms=[w.rstrip("s") for w in (dish_query or "").lower().split()]
        matches=[i for i in items if i.available and allowed(i,p) and all(w in i.name.lower() for w in terms) and (not max_price or i.price<=max_price) and (veg is None or (i.veg_type=="veg")==veg) and (not max_eta or eta(i,p)<=max_eta)]
        if matches:
            distance,_,_=route_distance(r,p)
            result.append({**restaurant_json(r),"matching":len(matches),"veg_matching":sum(i.veg_type=="veg" for i in matches),
                           "min_eta":min(eta(i,p) for i in matches),"distance_km":round(distance,1),
                           "travel_minutes":math.ceil(distance*3+5)})
    return result
def menu(db,p,id):
    r=db.get(Restaurant,id)
    if not r: fail("Restaurant not found",404)
    items=db.scalars(select(MenuItem).where(MenuItem.restaurant_id==id)
                     .options(selectinload(MenuItem.allergens),joinedload(MenuItem.restaurant))).all()
    return {"restaurant":restaurant_json(r),"dishes":[item_json(i,p) for i in items]}
def money(n): return Decimal(str(n)).quantize(CENT,rounding=ROUND_HALF_UP)
def breakdown(items):
    subtotal=money(sum(Decimal(str(i["price"]))*i["quantity"] for i in items))
    fee=Decimal(29) if items else Decimal(0)
    tax=money(subtotal*Decimal("0.05"))
    return dict(subtotal=float(subtotal),delivery_fee=float(fee),tax=float(tax),total=float(subtotal+fee+tax))
def lock_cart(db,uid):
    if not db.scalar(select(Cart).where(Cart.user_id==uid).with_for_update()): fail("Cart not found",404)
def cart(db,uid):
    p=profile(db,uid)
    rows=db.scalars(select(CartItem).where(CartItem.user_id==uid).order_by(CartItem.item_id)).all()
    items=[{**item_json(x.item,p),"quantity":x.quantity,"restaurant":x.item.restaurant.name} for x in rows]
    return {"items":items,**breakdown(items)}
def invalidate(db,uid):
    for preview in db.scalars(select(Preview).where(Preview.user_id==uid,Preview.consumed==False)):
        preview.consumed=True
def add(db,uid,id,quantity=1):
    if type(quantity)!=int or not 1<=quantity<=20: fail("Invalid quantity")
    lock_cart(db,uid)
    p=profile(db,uid); item=db.get(MenuItem,id)
    if not item or not item_json(item,p)["available"]: fail("Dish unavailable or conflicts with preferences")
    existing=db.scalars(select(CartItem).where(CartItem.user_id==uid)).all()
    if any(x.item.restaurant_id!=item.restaurant_id for x in existing): fail("Cart contains another restaurant")
    row=db.get(CartItem,(uid,id))
    if row:
        if row.quantity+quantity>20: fail("Maximum quantity is 20")
        row.quantity+=quantity
    else: db.add(CartItem(user_id=uid,item_id=id,quantity=quantity))
    invalidate(db,uid); db.flush()
    return cart(db,uid)
def update(db,uid,id,quantity):
    if type(quantity)!=int or not 0<=quantity<=20: fail("Invalid quantity")
    lock_cart(db,uid); row=db.get(CartItem,(uid,id))
    if not row: fail("Cart item not found",404)
    if quantity: row.quantity=quantity
    else: db.delete(row)
    invalidate(db,uid); db.flush()
    return cart(db,uid)

def replace_item(db,uid,id,replacement,quantity):
    if id==replacement or type(quantity)!=int or not 1<=quantity<=20: fail("Invalid replacement")
    lock_cart(db,uid)
    row=db.get(CartItem,(uid,id))
    if not row: fail("Cart item not found",404)
    if db.get(CartItem,(uid,replacement)): fail("Replacement is already in the cart")
    db.delete(row); db.flush()
    return add(db,uid,replacement,quantity)
def preview(db,uid):
    lock_cart(db,uid); c=cart(db,uid)
    if not c["items"]: fail("Cart is empty")
    if not all(i["available"] for i in c["items"]): fail("Cart is no longer available")
    row=Preview(user_id=uid,snapshot=c,expires=now()+timedelta(minutes=5))
    db.add(row); db.flush()
    return {**c,"confirmation_id":row.id,"requires_extra_confirmation":c["total"]>2000}
def order_json(o):
    return {**o.totals,"id":o.id,"created":int(o.created.timestamp()*1000),"status":o.status,"cancelled":o.status=="CANCELLED"}
def approve(db,uid,id,extra=False):
    lock_cart(db,uid)
    p=db.scalar(select(Preview).where(Preview.id==id,Preview.user_id==uid).with_for_update())
    if not p or p.consumed or p.expires<now() or cart(db,uid)!=p.snapshot: fail("A fresh cart preview is required")
    if p.snapshot["total"]>2000 and not extra: fail("Confirm the total above ₹2,000 again")
    p.approved=True;db.flush()
    return {"ok":True}
def place(db,uid,id,extra=False):
    lock_cart(db,uid)
    p=db.scalar(select(Preview).where(Preview.id==id,Preview.user_id==uid).with_for_update())
    if not p or p.consumed or p.expires<now(): fail("A fresh cart preview is required")
    if not p.approved: fail("Explicit checkout confirmation is required")
    c=cart(db,uid)
    if not c["items"] or not all(i["available"] for i in c["items"]) or c!=p.snapshot: fail("Cart changed; preview again")
    if c["total"]>2000 and not extra: fail("Confirm the total above ₹2,000 again")
    o=Order(user_id=uid,preview_id=p.id,totals={k:v for k,v in c.items() if k!="items"},status="PLACED")
    o.items=[OrderItem(item_id=i["id"],quantity=i["quantity"],snapshot=i) for i in c["items"]]
    db.add(o);db.flush()
    db.add(StatusHistory(order_id=o.id,status="PLACED"))
    p.consumed=True
    db.execute(delete(CartItem).where(CartItem.user_id==uid)); db.flush()
    return status(db,o)
def status(db,o):
    elapsed_seconds=max(0,(now()-o.created).total_seconds())
    if o.status!="CANCELLED":
        stages=["PLACED","ACCEPTED","PREPARING","OUT_FOR_DELIVERY","DELIVERED"]
        elapsed=max(0,int(elapsed_seconds//15))
        target=min(4,elapsed); current=stages.index(o.status)
        for stage in stages[current+1:target+1]:
            o.status=stage;db.add(StatusHistory(order_id=o.id,status=stage))
    progress=1.0 if o.status=="DELIVERED" else (min(1.0,max(0.0,(elapsed_seconds-45)/15)) if o.status=="OUT_FOR_DELIVERY" else 0.0)
    snapshots=[dict(row.snapshot) for row in o.items]
    if snapshots and "distance_km" not in snapshots[0]:
        first_row=o.items[0];dish=db.get(MenuItem,first_row.item_id);p=profile(db,o.user_id)
        if dish and p:
            distance,destination_lat,destination_lng=route_distance(dish.restaurant,p)
            travel_minutes=math.ceil(distance*3+5)
            snapshots[0].update(distance_km=round(distance,1),travel_minutes=travel_minutes,
                                restaurant_lat=dish.restaurant.lat,restaurant_lng=dish.restaurant.lng,
                                destination_lat=destination_lat,destination_lng=destination_lng,
                                destination_exact=p.lat is not None)
    route_distance_km=float(snapshots[0].get("distance_km",0)) if snapshots else 0.0
    return {**order_json(o),"items":snapshots,
            "delivery_distance_km":route_distance_km,"distance_travelled_km":round(route_distance_km*progress,1),
            "delivery_progress":round(progress,3),
            "travel_minutes":int(snapshots[0].get("travel_minutes",0)) if snapshots else 0}
def get_order(db,uid,id, cancel=False):
    o=db.scalar(select(Order).where(Order.id==id,Order.user_id==uid).with_for_update())
    if not o: fail("Order not found",404)
    result=status(db,o)
    if cancel:
        if o.status in ("OUT_FOR_DELIVERY","DELIVERED"): fail("Order can no longer be cancelled")
        if o.status!="CANCELLED":
            o.status="CANCELLED";db.add(StatusHistory(order_id=o.id,status=o.status))
        result=status(db,o)
    return result
def action(db,uid,name,args):
    p=profile(db,uid)
    if name=="search_restaurants": return search(db,p,**args)
    if name=="get_menu": return menu(db,p,args["restaurant_id"])
    if name=="add_to_cart": return add(db,uid,args["dish_id"],args.get("quantity",1))
    if name=="view_cart": return cart(db,uid)
    if name=="update_cart_item":
        if args.get("replacement_dish_id"):
            return replace_item(db,uid,args["dish_id"],args["replacement_dish_id"],args["quantity"])
        return update(db,uid,args["dish_id"],args["quantity"])
    if name=="preview_order": return preview(db,uid)
    if name=="place_order": return place(db,uid,args["confirmation_id"],args.get("extra_confirmation",False))
    if name in ("track_order","cancel_order"): return get_order(db,uid,args["order_id"],name=="cancel_order")
    fail("Unknown tool")
