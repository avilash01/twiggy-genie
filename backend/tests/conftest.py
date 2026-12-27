import os, subprocess, sys, uuid
import pytest

@pytest.fixture(scope="session")
def client():
    url=os.environ.get("TEST_DATABASE_URL")
    if not url: pytest.skip("Set TEST_DATABASE_URL to a dedicated PostgreSQL test database")
    os.environ["DATABASE_URL"]=url
    os.environ.setdefault("JWT_SECRET",uuid.uuid4().hex+uuid.uuid4().hex)
    from pathlib import Path
    root=Path(__file__).resolve().parents[1]
    subprocess.run([sys.executable,"-m","alembic","upgrade","head"],cwd=root,check=True)
    subprocess.run([sys.executable,"-m","twiggy.seed"],cwd=root,check=True)
    from fastapi.testclient import TestClient
    from twiggy.main import app
    with TestClient(app,base_url="http://127.0.0.1:8000") as c: yield c

@pytest.fixture
def accounts(client):
    import secrets
    password=secrets.token_urlsafe(24)
    email=str(uuid.uuid4())+"@example.com"
    def create(e):
        r=client.post("/api/auth/register",json={"email":e,"password":password})
        assert r.status_code==201,r.text
        return {"Authorization":"Bearer "+r.json()["token"]}
    return create(email),create(str(uuid.uuid4())+"@example.com"),email,password
