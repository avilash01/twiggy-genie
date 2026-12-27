import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {randomBytes,createHash} from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import {makeServer} from './server.js';
import {openStore} from './storage.js';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';

test('accounts, tokens, REST and MCP remain isolated',async()=>{
  const dir=mkdtempSync(path.join(os.tmpdir(),'twiggy-auth-'));
  const store=openStore(dir),server=makeServer(store,{evalEnabled:true});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port;
  const request=async(url,{token,body}={})=>{
    const response=await fetch(base+url,{method:body===undefined?'GET':'POST',
      headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},
      ...(body===undefined?{}:{body:JSON.stringify(body)})});
    return {status:response.status,json:await response.json()};
  };
  const clients=[];
  try{
    const password='a long test passphrase';
    assert.equal((await request('/api/bootstrap')).status,401);
    const a=await request('/api/auth/register',{body:{email:'alice@example.test',password}});
    const b=await request('/api/auth/register',{body:{email:'bob@example.test',password}});
    assert.equal(a.status,201);assert.equal(b.status,201);
    assert.equal((await request('/api/auth/register',{body:{email:'ALICE@example.test',password}})).status,400);
    assert.equal((await request('/api/auth/login',{body:{email:'alice@example.test',password:'wrong password here'}})).status,401);
    const login=await request('/api/auth/login',{body:{email:'ALICE@example.test',password}});
    assert.equal(login.status,200);
    const A=login.json.token,B=b.json.token;
    const crossOrigin=await fetch(base+'/api/bootstrap',{headers:{Authorization:'Bearer '+A,Origin:'https://untrusted.example'}});
    assert.equal(crossOrigin.status,403);
    assert.equal((await request('/api/bootstrap',{token:'x'.repeat(43)})).status,401);
    const action=(token,name,args={})=>request('/api/action',{token,body:{name,args}});
    assert.equal((await action(A,'add_to_cart',{dish_id:'D0001'})).status,200);
    assert.equal((await request('/api/bootstrap',{token:B})).json.cart.items.length,0);
    assert.equal((await request('/api/bootstrap?user_id=alice',{token:B})).json.cart.items.length,0);
    const preview=(await action(A,'preview_order')).json;
    assert.equal((await action(B,'place_order',{confirmation_id:preview.confirmation_id})).status,400);
    const order=(await action(A,'place_order',{confirmation_id:preview.confirmation_id})).json;
    assert.ok(order.id);
    assert.equal((await action(B,'track_order',{order_id:order.id})).status,400);
    assert.equal((await action(B,'cancel_order',{order_id:order.id})).status,400);
    assert.equal((await request('/api/orders',{token:B})).json.length,0);
    const chat=await fetch(base+'/api/chat',{method:'POST',headers:{Authorization:'Bearer '+A,'Content-Type':'application/json'},body:JSON.stringify({text:'preview cart'})});
    assert.equal(chat.status,200);await chat.text();
    assert.equal((await request('/api/chat/history',{token:A})).json.length,2);
    assert.deepEqual((await request('/api/chat/history',{token:B})).json,[]);
    const client=new Client({name:'isolation-test',version:'1'});clients.push(client);
    await client.connect(new StreamableHTTPClientTransport(new URL(base+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+B}}}));
    const result=await client.callTool({name:'track_order',arguments:{order_id:order.id}});
    assert.equal(result.isError,true);
    const invalid=new Client({name:'invalid-test',version:'1'});clients.push(invalid);
    await assert.rejects(()=>invalid.connect(new StreamableHTTPClientTransport(new URL(base+'/mcp'))));
    const expired=randomBytes(32).toString('base64url');
    const user=store.userByEmail('alice@example.test');
    store.issueToken(createHash('sha256').update(expired).digest('hex'),user.id,Date.now()-1000);
    assert.equal((await request('/api/bootstrap',{token:expired})).status,401);
    const evalUser=await request('/api/eval/token',{body:{city:'Pune',diet:'jain',allergens:['peanut'],budget:500}});
    assert.equal(evalUser.status,201);
    assert.equal((await request('/api/bootstrap',{token:evalUser.json.token})).json.profile.city,'Pune');
    const logout=await fetch(base+'/api/auth/logout',{method:'POST',headers:{Authorization:'Bearer '+A}});
    assert.equal(logout.status,200);
    assert.equal((await request('/api/bootstrap',{token:A})).status,401);
    assert.equal((await request('/api/bootstrap',{token:B})).status,200);
  }finally{
    await Promise.all(clients.map(c=>c.close().catch(()=>{})));
    await new Promise(resolve=>server.close(resolve));store.close();rmSync(dir,{recursive:true,force:true});
  }
});
