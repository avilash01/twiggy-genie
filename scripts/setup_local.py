"""Create ignored local configuration without printing secrets."""
from pathlib import Path
from getpass import getpass
from urllib.parse import quote
import secrets, json

root=Path(__file__).resolve().parents[1]
target=root/".env.local"
if target.exists(): raise SystemExit(".env.local already exists; edit it manually.")
password=secrets.token_urlsafe(32)
key=getpass("OpenAI API key (optional, blank skips): ")
if "\n" in password or "\n" in key: raise SystemExit("Invalid configuration")
values={"POSTGRES_PASSWORD":password,
        "DATABASE_URL":"postgresql://twiggy:"+quote(password,safe="")+"@127.0.0.1:5432/twiggy",
        "JWT_SECRET":secrets.token_urlsafe(48),"CORS_ORIGINS":"http://localhost:3000,http://127.0.0.1:3000",
        "MCP_ALLOWED_ORIGINS":"http://localhost:3000,http://127.0.0.1:3000","OPENAI_MODEL":"gpt-4o-mini"}
if key: values["OPENAI_API_KEY"]=key
with target.open("x",encoding="utf-8") as f:
    for k,v in values.items(): f.write(k+"="+json.dumps(v)+"\n")
print("Created .env.local. Keep it private.")
