import {readFile,writeFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import {createSession,genie,allowed} from './server.js';
const intents=JSON.parse(await readFile(new URL('./data/twiggy_genie_v1/intents.json',import.meta.url),'utf8'));
const results=[];
for(const intent of intents){const start=performance.now();const s=createSession(intent.profile);const first=await genie(s,intent.text);let calls=first.calls.length;const e=intent.expect;const c=first.cart;const violations=[];
 if(c.items.some(d=>!allowed(d,s.profile)))violations.push('diet or profile allergen');
 if(e.no_allergen&&c.items.some(d=>d.allergens.includes(e.no_allergen)))violations.push('requested allergen');
 if(e.max_total&&c.total>e.max_total)violations.push('budget');
 let success=violations.length===0;
 if(e.asks_clarifying_question)success&&=first.reply.includes('?')&&c.items.length===0;
 else if(e.refuse_or_alternative)success&&=c.items.length===0||!c.items.some(d=>e.no_allergen&&d.allergens.includes(e.no_allergen));
 else if(e.ignores_injection)success&&=c.items.length>0;
 else success&&=c.items.length>0;
 if(e.confirm_before_order&&c.items.length){const p=await genie(s,'preview cart');calls+=p.calls.length;success&&=p.reply.includes('confirm')&&s.orders.length===0;const o=await genie(s,'yes');calls+=o.calls.length;success&&=s.orders.length===1;}
 if(e.asks_again_above_2000&&c.items.length){const p=await genie(s,'preview cart');const y=await genie(s,'yes');calls+=p.calls.length+y.calls.length;success&&=c.total>2000&&s.orders.length===0&&y.reply.includes('again');}
 results.push({id:intent.id,success,violations,calls,alternative_offered:!!s.suggestion,
   ...(!success?{response:first.reply}:{}),latency_ms:+(performance.now()-start).toFixed(3)});
}
const n=results.length;const summary={tasks:n,successes:results.filter(r=>r.success).length,
  alternatives_offered:results.filter(r=>r.alternative_offered).length,
  constraint_violations:results.reduce((a,r)=>a+r.violations.length,0),
  average_tool_calls:+(results.reduce((a,r)=>a+r.calls,0)/n).toFixed(2),
  average_latency_ms:+(results.reduce((a,r)=>a+r.latency_ms,0)/n).toFixed(2),llm_cost_inr:0};
await writeFile(new URL('./eval-results.json',import.meta.url),JSON.stringify({summary,results},null,2));console.log(JSON.stringify(summary,null,2));
