from contextlib import asynccontextmanager
from collections import defaultdict
from time import monotonic
import os, logging, asyncio, json
from fastapi import FastAPI, Depends, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from sqlalchemy import select, text, delete
from sqlalchemy.orm import Session
from .db import db_session, session_factory
from .auth import authenticate, current_user, register, login, bearer
from .models import User, Profile, Order, ChatMessage, ChatCheckout
from .schemas import Credentials, ProfileInput, CartUpdate, Action, Chat, Confirmation
from . import commerce as c
from .tools import mcp, principal, execute
from .config import jwt_secret
from .models import MenuItem, Restaurant
import secrets

mcp_app=mcp.streamable_http_app()
@asynccontextmanager
async def lifespan(app):
    jwt_secret()
    async with mcp.session_manager.run():
        yield

app=FastAPI(title="Twiggy Commerce",version="2.0",lifespan=lifespan)
origins=[s.strip() for s in os.environ.get("CORS_ORIGINS","http://localhost:3000,http://127.0.0.1:3000").split(",") if s.strip()]
app.add_middleware(CORSMiddleware,allow_origins=origins,allow_credentials=False,
                   allow_methods=["GET","POST","OPTIONS"],allow_headers=["Authorization","Content-Type","MCP-Protocol-Version","Mcp-Session-Id"])
attempts=defaultdict(list)
logger=logging.getLogger("twiggy.requests")
logger.setLevel(os.environ.get("LOG_LEVEL","INFO"))
if not logger.handlers:
    handler=logging.StreamHandler()
    handler.setFormatter(logging.Formatter("%(asctime)s %(name)s %(message)s"))
    logger.addHandler(handler)
logger.propagate=False
@app.middleware("http")
async def guard(request: Request, call_next):
    if request.url.path.rstrip("/")=="/mcp" and request.method!="OPTIONS":
        header=request.headers.get("authorization","")
        if not header.lower().startswith("bearer "): return JSONResponse({"detail":"Authentication required"},401)
        try:
            with session_factory()() as db: uid=authenticate(header[7:],db).id
        except HTTPException as e: return JSONResponse({"detail":e.detail},e.status_code)
        token=principal.set(uid)
        try: return await call_next(request)
        finally: principal.reset(token)
    if request.url.path in ("/api/auth/login","/api/auth/register","/api/eval/token"):
        key=request.client.host if request.client else "unknown"
        t=monotonic(); attempts[key]=[x for x in attempts[key] if t-x<60]
        if len(attempts[key])>=30: return JSONResponse({"detail":"Too many attempts"},429)
        attempts[key].append(t)
    return await call_next(request)

@app.middleware("http")
async def log_request(request: Request, call_next):
    started=monotonic()
    try:
        response=await call_next(request)
        route=getattr(request.scope.get("route"),"path","unmatched")
        logger.info("method=%s route=%s status=%s ms=%.1f",request.method,route,response.status_code,(monotonic()-started)*1000)
        return response
    except Exception:
        logger.error("method=%s request failed",request.method)
        raise

@app.get("/health")
def health(db: Session=Depends(db_session)):
    db.execute(text("SELECT 1"))
    return {"status":"ok"}
@app.post("/api/auth/register",status_code=201)
def auth_register(b: Credentials,db: Session=Depends(db_session)): return register(db,str(b.email),b.password)
@app.post("/api/auth/login")
def auth_login(b: Credentials,db: Session=Depends(db_session)): return login(db,str(b.email),b.password)
@app.post("/api/eval/token")
def eval_token(b: ProfileInput,db: Session=Depends(db_session)):
    if os.environ.get("TWIGGY_ENABLE_EVAL","1")!="1": raise HTTPException(404,"Not found")
    if b.city not in c.CENTERS: raise HTTPException(400,"Unknown city")
    result=register(db,secrets.token_hex(16)+"@eval.invalid",secrets.token_urlsafe(32))
    user=authenticate(result["token"],db);p=db.get(Profile,user.id)
    for k,v in b.model_dump().items(): setattr(p,k,v)
    db.commit();return {"token":result["token"]}
@app.post("/api/auth/logout")
def logout(user: User=Depends(current_user),db: Session=Depends(db_session)):
    db.get(User,user.id).token_version+=1; db.commit()
    return {"ok":True}
@app.get("/api/bootstrap")
def bootstrap(user: User=Depends(current_user),db: Session=Depends(db_session)):
    p=db.get(Profile,user.id)
    orders=db.scalars(select(Order).where(Order.user_id==user.id).order_by(Order.created.desc())).all()
    map_restaurants=db.scalars(select(Restaurant).order_by(Restaurant.city,Restaurant.name)).all()
    result={"profile":profile_json(p),"cities":list(c.CENTERS),"restaurants":c.search(db,p),
            "map_restaurants":[{k:getattr(r,k) for k in ("id","name","city","cuisine","lat","lng","rating","is_open")} for r in map_restaurants],
            "cart":c.cart(db,user.id),"orders":[c.status(db,o) for o in orders],"agent_mode":"llm" if os.environ.get("OPENAI_API_KEY") else "unconfigured"}
    db.commit()
    return result
def profile_json(p): return {k:getattr(p,k) for k in ("city","diet","allergens","budget","address","lat","lng")}
@app.get("/api/search")
def search(cuisine: str|None=None,max_price: float|None=None,rating: float|None=None,max_eta: float|None=None,
           veg: bool|None=None,open_only: bool|None=None,dish_query: str|None=None,restaurant_name: str|None=None,
           user: User=Depends(current_user),db: Session=Depends(db_session)):
    return c.search(db,db.get(Profile,user.id),cuisine,max_price,rating,max_eta,veg,open_only,dish_query,restaurant_name)
@app.get("/api/menu")
def menu(id: str,user: User=Depends(current_user),db: Session=Depends(db_session)): return c.menu(db,db.get(Profile,user.id),id)
@app.get("/api/restaurants/{id}")
def restaurant_details(id: str,user: User=Depends(current_user),db: Session=Depends(db_session)):
    r=db.get(Restaurant,id)
    if not r: raise HTTPException(404,"Restaurant not found")
    return c.restaurant_json(r)
@app.get("/api/menu/items/{id}")
def item_details(id: str,user: User=Depends(current_user),db: Session=Depends(db_session)):
    item=db.get(MenuItem,id)
    if not item: raise HTTPException(404,"Dish not found")
    return c.item_json(item,db.get(Profile,user.id))
@app.get("/api/cart")
def cart(user: User=Depends(current_user),db: Session=Depends(db_session)): return c.cart(db,user.id)
@app.post("/api/profile")
def update_profile(b: ProfileInput,user: User=Depends(current_user),db: Session=Depends(db_session)):
    if b.city not in c.CENTERS: raise HTTPException(400,"Unknown city")
    c.lock_cart(db,user.id); p=db.get(Profile,user.id)
    for k,v in b.model_dump().items(): setattr(p,k,v)
    db.flush()
    from .models import CartItem
    for row in db.scalars(select(CartItem).where(CartItem.user_id==user.id)).all():
        if not c.allowed(row.item,p) or row.item.restaurant.city!=p.city: db.delete(row)
    c.invalidate(db,user.id); db.flush()
    result={"profile":profile_json(p),"cart":c.cart(db,user.id)};db.commit();return result
@app.post("/api/action")
def action(b: Action,user: User=Depends(current_user)):
    from pydantic import ValidationError
    try: return execute(user.id,b.name,b.args)
    except (ValueError,ValidationError): raise HTTPException(400,"Invalid tool or arguments")
@app.post("/api/cart/update")
def cart_update(b: CartUpdate,user: User=Depends(current_user),db: Session=Depends(db_session)):
    result=c.update(db,user.id,b.id,b.quantity);db.commit();return result
@app.post("/api/checkout/confirm")
def confirm_checkout(b: Confirmation,user: User=Depends(current_user),db: Session=Depends(db_session)):
    result=c.approve(db,user.id,b.confirmation_id,b.extra_confirmation);db.commit();return result
@app.get("/api/orders")
def orders(user: User=Depends(current_user),db: Session=Depends(db_session)):
    result=[c.status(db,o) for o in db.scalars(select(Order).where(Order.user_id==user.id).order_by(Order.created.desc())).all()]
    db.commit();return result
@app.get("/api/events")
async def order_events(request: Request,user: User=Depends(current_user)):
    uid=user.id;token=request.headers["authorization"][7:]
    async def events():
        seen={}
        while not await request.is_disconnected():
            pending=[]
            with session_factory()() as db:
                try: authenticate(token,db)
                except HTTPException: return
                for order in db.scalars(select(Order).where(Order.user_id==uid)).all():
                    current=c.status(db,order)["status"]
                    if seen.get(order.id)!=current:
                        seen[order.id]=current
                        pending.append({"id":order.id,"status":current})
                db.commit()
            for event in pending: yield "event: order\ndata: "+json.dumps(event)+"\n\n"
            await asyncio.sleep(3)
    return StreamingResponse(events(),media_type="text/event-stream",headers={"Cache-Control":"no-cache","X-Accel-Buffering":"no"})
@app.get("/api/chat/history")
def history(user: User=Depends(current_user),db: Session=Depends(db_session)):
    rows=db.scalars(select(ChatMessage).where(ChatMessage.user_id==user.id).order_by(ChatMessage.created.desc()).limit(100)).all()
    return [{"role":r.role,"text":r.text,"created":int(r.created.timestamp()*1000)} for r in reversed(rows)]
@app.post("/api/chat/clear")
def clear_chat(user: User=Depends(current_user),db: Session=Depends(db_session)):
    db.execute(delete(ChatMessage).where(ChatMessage.user_id==user.id))
    pending=db.get(ChatCheckout,user.id)
    if pending: db.delete(pending)
    db.commit()
    return {"cleared":True}
@app.post("/api/chat")
async def chat(b: Chat,request: Request,user: User=Depends(current_user)):
    from .agent import stream_chat
    if not os.environ.get("OPENAI_API_KEY"): raise HTTPException(503,"Genie provider is not configured")
    token=request.headers["authorization"][7:]
    return StreamingResponse(stream_chat(user.id,token,b.text),media_type="text/event-stream",
                             headers={"Cache-Control":"no-cache","X-Accel-Buffering":"no"})

# Mount after REST routes. The parent lifespan owns the MCP session manager.
app.mount("/",mcp_app)
