import test from 'node:test';
import assert from 'node:assert/strict';
import {createSession,genie} from './server.js';

test('Genie enforces total budget, ETA, allergens and explicit confirmation',async()=>{
  const s=createSession({diet:'veg'});
  const denied=await genie(s,'Order dosa with no sesame');assert.match(denied.reply,/cannot verify/);assert.equal(s.cart.length,0);
  const tight=await genie(s,'Find something spicy under 300, no peanuts, within 30 minutes');
  assert.equal(tight.cart.items.length,0);
  const result=await genie(s,'Find something spicy under 300, no peanuts, within 60 minutes');
  assert.ok(result.cart.total<=300);assert.ok(result.cart.items.every(d=>d.veg_type==='veg'&&!d.allergens.includes('peanut')));
  assert.ok(result.calls.includes('get_menu'));assert.ok(result.calls.includes('add_to_cart'));
  assert.equal(result.tool_results.length,result.calls.length);
  await genie(s,'preview cart');await genie(s,'yes but add another');assert.equal(s.orders.length,0);
});

test('clarification, quantity edit and confirmation form a conversation',async()=>{
  const session=createSession({diet:'veg'});
  assert.match((await genie(session,'something nice')).reply,/cuisine/);
  const result=await genie(session,'South Indian');assert.ok(result.cart.items.length);
  await genie(session,'make it two');assert.equal(session.cart[0].quantity,2);
  assert.match((await genie(session,'preview cart')).reply,/Cart preview/);assert.equal(session.orders.length,0);
  await genie(session,'yes');assert.equal(session.orders.length,1);
});

test('usual repeats a previous order for review',async()=>{
  const session=createSession({diet:'veg'});
  await genie(session,'Find something spicy under 300');
  await genie(session,'preview cart');await genie(session,'yes');
  assert.equal(session.orders.length,1);
  const result=await genie(session,'order my usual');
  assert.match(result.reply,/preview cart/);
  assert.equal(result.cart.total,session.orders[0].total);
  assert.equal(session.orders.length,1);
});

test('an unavailable dish offers an alternative without ordering it',async()=>{
  const session=createSession({city:'Pune',diet:'veg',budget:400});
  const result=await genie(session,'order paneer biryani for the office');
  assert.ok(session.suggestion);assert.match(result.reply,/instead\?/);
  assert.equal(session.cart.length,0);
  await genie(session,'yes');assert.ok(session.cart.length);assert.equal(session.orders.length,0);
  await genie(session,'preview cart');
  if(session.pending.requires_extra_confirmation){
    assert.match((await genie(session,'yes')).reply,/confirm again/);assert.equal(session.orders.length,0);
  }
  await genie(session,'yes');assert.equal(session.orders.length,1);
});
