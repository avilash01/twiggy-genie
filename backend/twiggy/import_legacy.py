"""Explicit, read-only import of the old SQLite database into PostgreSQL."""
import argparse, json, sqlite3
from datetime import datetime, timezone
from pathlib import Path
from .db import session_factory
from .models import User, Profile, Cart, CartItem, Preview, Order, OrderItem, StatusHistory, MenuItem, ChatMessage
from .seed import ALLERGENS

def import_database(source, legacy_owner=None):
    uri=Path(source).resolve().as_uri()+"?mode=ro"
    old=sqlite3.connect(uri,uri=True);old.row_factory=sqlite3.Row
    counts={"users":0,"orders":0,"messages":0}
    try:
      tables={r[0] for r in old.execute("SELECT name FROM sqlite_master WHERE type='table'")}
      with session_factory()() as db, db.begin():
        def add_cart(uid, value):
            for row in (value or {}).get("items",[]):
                if not db.get(MenuItem,row["id"]): raise ValueError("Unknown cart item ID")
                q=row.get("quantity",1)
                if not isinstance(q,int) or not 1<=q<=20: raise ValueError("Invalid cart quantity")
                if not db.get(CartItem,(uid,row["id"])): db.add(CartItem(user_id=uid,item_id=row["id"],quantity=q))
        def add_order(uid, value):
            if db.get(Order,value["id"]): return
            items=value.get("items",[])
            for i in items:
                if not db.get(MenuItem,i["id"]): raise ValueError("Unknown order item ID")
            created=datetime.fromtimestamp(value["created"]/1000,timezone.utc)
            preview=Preview(user_id=uid,snapshot=value,expires=created,consumed=True)
            db.add(preview);db.flush()
            total=value.get("total",0)
            totals={"subtotal":value.get("subtotal",total),"delivery_fee":value.get("delivery_fee",0),
                    "tax":value.get("tax",0),"total":total}
            status="CANCELLED" if value.get("cancelled") else "PLACED"
            order=Order(id=value["id"],user_id=uid,preview_id=preview.id,created=created,status=status,totals=totals)
            order.items=[OrderItem(item_id=i["id"],quantity=i["quantity"],snapshot=i) for i in items]
            db.add(order);db.flush();db.add(StatusHistory(order_id=order.id,status=status,created=created));counts["orders"]+=1
        if "users" in tables:
          for row in old.execute("SELECT * FROM users"):
            uid=row["id"]
            if db.get(User,uid): continue
            if not row["password_hash"].startswith(("$2a$","$2b$","$2y$")): raise ValueError("Unsupported password hash")
            db.add(User(id=uid,email=row["email"],password_hash=row["password_hash"],token_version=0));db.flush()
            profile=old.execute("SELECT value FROM profiles WHERE user_id=?",(uid,)).fetchone()
            p=json.loads(profile[0]) if profile else {}
            p={k:v for k,v in p.items() if k in ("city","diet","allergens","budget","address","lat","lng")}
            if not set(p.get("allergens",[]))<=ALLERGENS: raise ValueError("Unknown profile allergen")
            db.add_all([Profile(user_id=uid,**p),Cart(user_id=uid)]);db.flush()
            cart=old.execute("SELECT value FROM carts WHERE user_id=?",(uid,)).fetchone()
            if cart: add_cart(uid,json.loads(cart[0]))
            for order in old.execute("SELECT value FROM user_orders WHERE user_id=?",(uid,)): add_order(uid,json.loads(order[0]))
            if "chat_messages" in tables:
              for m in old.execute("SELECT role,text,created FROM chat_messages WHERE user_id=? ORDER BY id",(uid,)):
                db.add(ChatMessage(user_id=uid,role=m[0],text=m[1],created=datetime.fromtimestamp(m[2]/1000,timezone.utc)));counts["messages"]+=1
            counts["users"]+=1
        if legacy_owner:
          if not db.get(User,legacy_owner): raise ValueError("Legacy owner must be an imported or existing user ID")
          if "local_state" in tables:
            row=old.execute("SELECT value FROM local_state WHERE name='cart'").fetchone()
            if row:
              value=json.loads(row[0]);add_cart(legacy_owner,{"items":value} if isinstance(value,list) else value)
          if "orders" in tables:
            for row in old.execute("SELECT value FROM orders"): add_order(legacy_owner,json.loads(row[0]))
      return counts
    finally: old.close()

if __name__=="__main__":
    parser=argparse.ArgumentParser();parser.add_argument("sqlite_file");parser.add_argument("--legacy-owner")
    args=parser.parse_args();print(import_database(args.sqlite_file,args.legacy_owner))
