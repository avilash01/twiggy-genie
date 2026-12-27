"""Real HTTP/MCP/PostgreSQL integration with a test-only OpenAI protocol fixture."""
import json, os, socket, subprocess, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import httpx

def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1",0));return s.getsockname()[1]

class ProviderFixture(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def do_POST(self):
        body=json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        if not body.get("stream"):
            plan={"diet":"veg","allergens":["peanut"],"unknown_allergen":False,
                  "max_total":500,"max_minutes":None,"spicy":True}
            result={"choices":[{"message":{"role":"assistant","content":json.dumps(plan)}}]}
            self.send_response(200);self.send_header("Content-Type","application/json");self.end_headers()
            self.wfile.write(json.dumps(result).encode());return
        messages=body["messages"]
        last=messages[-1]
        if last["role"]!="tool": name,args="search_restaurants",{}
        elif last.get("name")=="unused": name,args="",{}
        else:
            previous=[m["tool_calls"][0]["function"]["name"] for m in messages if m.get("tool_calls")]
            if previous[-1]=="search_restaurants": name,args="get_menu",{"restaurant_id":"R001"}
            elif previous[-1]=="get_menu": name,args="add_to_cart",{"dish_id":"D0001","quantity":1}
            else: name,args="",{}
        delta={"tool_calls":[{"index":0,"id":"call_"+name,"type":"function",
                             "function":{"name":name,"arguments":json.dumps(args)}}]} if name else {"content":"Your cart is ready. Review it before ordering."}
        chunk={"id":"fixture","object":"chat.completion.chunk","created":1,"model":"fixture",
               "choices":[{"index":0,"delta":delta,"finish_reason":None}]}
        self.send_response(200);self.send_header("Content-Type","text/event-stream");self.end_headers()
        self.wfile.write(("data: "+json.dumps(chunk)+"\n\ndata: [DONE]\n\n").encode())

def test_provider_to_mcp_to_postgres(client,accounts):
    a,_,_,_=accounts
    provider=ThreadingHTTPServer(("127.0.0.1",0),ProviderFixture)
    thread=threading.Thread(target=provider.serve_forever,daemon=True);thread.start()
    port=free_port();base="http://127.0.0.1:"+str(port)
    env={**os.environ,"DATABASE_URL":os.environ["TEST_DATABASE_URL"],"OPENAI_API_KEY":"fixture-only",
         "OPENAI_BASE_URL":"http://127.0.0.1:"+str(provider.server_port)+"/v1",
         "OPENAI_MODEL":"fixture","MCP_INTERNAL_URL":base+"/mcp"}
    cwd=Path(__file__).resolve().parents[1]
    process=subprocess.Popen([sys.executable,"-m","uvicorn","twiggy.main:app","--host","127.0.0.1","--port",str(port),"--no-access-log"],
                             cwd=cwd,env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    try:
        with httpx.Client(timeout=60) as http:
            for _ in range(100):
                try:
                    if http.get(base+"/health",timeout=1).status_code==200: break
                except httpx.HTTPError: pass
                time.sleep(.1)
            else: raise AssertionError("API failed to start")
            r=http.post(base+"/api/chat",headers=a,json={"text":"Order spicy vegetarian, no peanuts"})
            assert r.status_code==200
            events=[json.loads(line[6:]) for line in r.text.splitlines() if line.startswith("data: ")]
            assert [e["tool"] for e in events if "tool" in e]==["view_cart","search_restaurants","get_menu","add_to_cart","preview_order"]
            assert events[-1].get("done"),events[-1]
            cart=http.get(base+"/api/cart",headers=a).json()
            assert cart["items"] and cart["items"][0]["spice_level"]>=4 and cart["total"]<=500
            profile=http.get(base+"/api/bootstrap",headers=a).json()["profile"]
            assert http.post(base+"/api/profile",headers=a,json={**profile,"budget":2000}).status_code==200
            swap=http.post(base+"/api/chat",headers=a,json={"text":"swap the "+cart["items"][0]["name"]+" for something less spicy"})
            events=[json.loads(line[6:]) for line in swap.text.splitlines() if line.startswith("data: ")]
            assert any(e.get("tool")=="update_cart_item" for e in events),events[-1]
            replacement=http.get(base+"/api/cart",headers=a).json()["items"][0]
            assert replacement["spice_level"]<cart["items"][0]["spice_level"]
            edit=http.post(base+"/api/chat",headers=a,json={"text":"make it two"})
            assert 'update_cart_item' in edit.text
            assert http.get(base+"/api/cart",headers=a).json()["items"][0]["quantity"]==2
            confirmed=http.post(base+"/api/chat",headers=a,json={"text":"yes"})
            events=[json.loads(line[6:]) for line in confirmed.text.splitlines() if line.startswith("data: ")]
            assert any(e.get("tool")=="place_order" for e in events)
            assert len(http.get(base+"/api/orders",headers=a).json())==1
    finally:
        process.terminate();process.wait(timeout=15);provider.shutdown();provider.server_close()
