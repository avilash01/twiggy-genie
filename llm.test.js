import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {createPlanner} from './llm.js';

test('optional LangChain planner validates structured provider output',async()=>{
  assert.equal(createPlanner({}),null);
  assert.throws(()=>createPlanner({TWIGGY_LLM_MODEL:'test'}));
  let received;
  const server=http.createServer(async(req,res)=>{
    let body='';for await(const chunk of req)body+=chunk;
    received=JSON.parse(body);
    const args={diet:'veg',allergens:['peanut'],unknown_allergen:false,max_total:300,max_minutes:30,spicy:true};
    res.writeHead(200,{'Content-Type':'application/json'});
    res.end(JSON.stringify({id:'test',object:'chat.completion',created:1,model:'test',choices:[{index:0,
      message:{role:'assistant',content:null,tool_calls:[{id:'call_test',type:'function',function:{name:'food_request',arguments:JSON.stringify(args)}}]},finish_reason:'tool_calls'}],usage:{prompt_tokens:1,completion_tokens:1,total_tokens:2}}));
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  try{
    const plan=await createPlanner({TWIGGY_LLM_MODEL:'test',OPENAI_API_KEY:randomBytes(32).toString('hex'),
      OPENAI_BASE_URL:'http://127.0.0.1:'+server.address().port+'/v1'})('Spicy vegetarian under 300, no peanuts');
    assert.equal(plan.max_total,300);assert.deepEqual(plan.allergens,['peanut']);
    assert.equal(received.tools[0].function.name,'food_request');
  }finally{await new Promise(resolve=>server.close(resolve));}
});
