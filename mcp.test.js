import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {server} from './server.js';

test('official MCP client completes the local HTTP order flow',async()=>{
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const client=new Client({name:'twiggy-test',version:'1.0.0'});
  try{
    await client.connect(new StreamableHTTPClientTransport(new URL('http://127.0.0.1:'+server.address().port+'/mcp')));
    const list=await client.listTools();
    assert.equal(list.tools.length,8);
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
    const preview=await call('preview_order');
    const order=await call('place_order',{confirmation_id:preview.confirmation_id});
    assert.equal(order.status,'PLACED');
    assert.equal((await call('track_order',{order_id:order.id})).id,order.id);
    assert.equal((await call('cancel_order',{order_id:order.id})).status,'CANCELLED');
  }finally{
    await client.close();
    await new Promise(resolve=>server.close(resolve));
  }
});
