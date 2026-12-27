from datetime import datetime, timedelta, timezone
from uuid import uuid4
import bcrypt, jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session
from sqlalchemy import select
from .config import jwt_secret
from .db import db_session
from .models import User, Profile, Cart

bearer = HTTPBearer(auto_error=False)
def password_hash(password):
    raw = password.encode()
    if len(password) < 12 or len(raw) > 72: raise HTTPException(400, "Password must be at least 12 characters and at most 72 bytes")
    return bcrypt.hashpw(raw, bcrypt.gensalt(rounds=12)).decode()

def issue(user):
    now = datetime.now(timezone.utc)
    expires = now + timedelta(hours=24)
    token = jwt.encode({"sub":user.id,"ver":user.token_version,"iat":now,"exp":expires,
                        "iss":"twiggy","aud":"twiggy-api","jti":str(uuid4())}, jwt_secret(), algorithm="HS256")
    return {"token":token,"expires_at":int(expires.timestamp()*1000),"token_type":"bearer"}

def authenticate(token, db):
    try:
        claims = jwt.decode(token, jwt_secret(), algorithms=["HS256"], audience="twiggy-api",
                            issuer="twiggy", options={"require":["sub","exp","iat","ver","jti"]})
        user = db.get(User, claims["sub"])
        if not user or user.token_version != claims["ver"]: raise ValueError()
        return user
    except (jwt.PyJWTError, ValueError, TypeError):
        raise HTTPException(401, "Invalid or expired token", headers={"WWW-Authenticate":"Bearer"})

def current_user(credentials: HTTPAuthorizationCredentials = Depends(bearer), db: Session = Depends(db_session)):
    if not credentials: raise HTTPException(401, "Authentication required")
    return authenticate(credentials.credentials, db)

def register(db, email, password):
    from sqlalchemy.exc import IntegrityError
    email = email.strip().lower()
    if db.scalar(select(User).where(User.email == email)): raise HTTPException(409, "Email already registered")
    user = User(email=email, password_hash=password_hash(password), token_version=0)
    db.add(user)
    try:
        db.flush()
        db.add_all([Profile(user_id=user.id), Cart(user_id=user.id)])
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Email already registered")
    return issue(user)

def login(db, email, password):
    user = db.scalar(select(User).where(User.email == email.strip().lower()))
    raw = password.encode()
    try: ok = len(raw) <= 72 and user and bcrypt.checkpw(raw,user.password_hash.encode())
    except ValueError: ok = False
    if not ok: raise HTTPException(401, "Invalid email or password")
    return issue(user)
