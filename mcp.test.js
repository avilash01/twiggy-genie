import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {makeServer} from './server.js';
import {openStore} from './storage.js';
import {mkdtempSync,rmSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createMcpClient} from './public/mcp-client.js';

test('official MCP client completes the local HTTP order flow',async()=>{
  const dir=mkdtempSync(path.join(os.tmpdir(),'twiggy-mcp-'));
  const store=openStore(dir),server=makeServer(store);
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const client=new Client({name:'twiggy-test',version:'1.0.0'});
  try{
    const base='http://127.0.0.1:'+server.address().port;
    const response=await fetch(base+'/api/auth/register',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({email:'mcp-test@example.test',password:'test password for mcp'})});
    assert.equal(response.status,201);
    const {token}=await response.json();
    const webClient=createMcpClient(base+'/mcp',()=>token);
    const handshake=await webClient.connect();
    assert.equal(handshake.serverInfo.name,'twiggy-genie');
    assert.equal((await webClient.listTools()).tools.length,9);
    const webCart=await webClient.callTool('view_cart',{});
    assert.deepEqual(webCart.structuredContent.result.items,[]);
    await client.connect(new StreamableHTTPClientTransport(new URL(base+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+token}}}));
    const list=await client.listTools();
    assert.equal(list.tools.length,9);
    assert.ok(list.tools.every(t=>t.inputSchema&&t.outputSchema));
    const call=async(name,args={})=>{
      const response=await client.callTool({name,arguments:args});
      assert.ok(!response.isError,JSON.stringify(response));
      return response.structuredContent.result;
    };
    const restaurants=await call('search_restaurants',{cuisine:'South Indian',veg:true});
    assert.ok(restaurants.length);
    const menu=await call('get_menu',{restaurant_id:restaurants[0].id});
    assert.ok(menu.dishes.length);
    await call('add_to_cart',{dish_id:'D0001'});
    assert.equal((await call('view_cart')).items.length,1);
    assert.equal((await call('update_cart_item',{dish_id:'D0001',quantity:2})).items[0].quantity,2);
    await call('update_cart_item',{dish_id:'D0001',quantity:1});
    const invalid=await client.callTool({name:'update_cart_item',arguments:{dish_id:'D0001',quantity:21}});
    assert.equal(invalid.isError,true);
    const preview=await call('preview_order');
    const order=await call('place_order',{confirmation_id:preview.confirmation_id});
    assert.equal(order.status,'PLACED');
    assert.equal((await call('track_order',{order_id:order.id})).id,order.id);
    assert.equal((await call('cancel_order',{order_id:order.id})).status,'CANCELLED');
  }finally{
    await client.close();
    await new Promise(resolve=>server.close(resolve));
    store.close();rmSync(dir,{recursive:true,force:true});
  }
});
