from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from .config import database_url

_engine = None
_factory = None
def session_factory():
    global _engine, _factory
    if _factory is None:
        _engine = create_engine(database_url(), pool_pre_ping=True)
        _factory = sessionmaker(_engine, expire_on_commit=False)
    return _factory

def db_session():
    with session_factory()() as db:
        yield db
