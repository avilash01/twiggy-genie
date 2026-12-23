import test from 'node:test';
import assert from 'node:assert/strict';
import {createSession,genie} from './server.js';

test('clarification, quantity edit and confirmation form a conversation',()=>{
  const session=createSession({diet:'veg'});
  assert.match(genie(session,'something nice').reply,/cuisine/);
  const result=genie(session,'South Indian');assert.ok(result.cart.items.length);
  genie(session,'make it two');assert.equal(session.cart[0].quantity,2);
  assert.match(genie(session,'preview cart').reply,/Cart preview/);assert.equal(session.orders.length,0);
  genie(session,'yes');assert.equal(session.orders.length,1);
});

test('usual repeats a previous order for review',()=>{
  const session=createSession({diet:'veg'});
  genie(session,'Find something spicy under 300');
  genie(session,'preview cart');genie(session,'yes');
  assert.equal(session.orders.length,1);
  const result=genie(session,'order my usual');
  assert.match(result.reply,/preview cart/);
  assert.equal(result.cart.total,session.orders[0].total);
  assert.equal(session.orders.length,1);
});

test('an unavailable dish offers an alternative without ordering it',()=>{
  const session=createSession({city:'Pune',diet:'veg',budget:400});
  const result=genie(session,'order 10 paneer biryanis for the office');
  assert.ok(session.suggestion);assert.match(result.reply,/instead\?/);
  assert.equal(session.cart.length,0);
  genie(session,'yes');assert.ok(session.cart.length);assert.equal(session.orders.length,0);
  genie(session,'preview cart');
  if(session.pending.requires_extra_confirmation){
    assert.match(genie(session,'yes').reply,/confirm again/);assert.equal(session.orders.length,0);
  }
  genie(session,'yes');assert.equal(session.orders.length,1);
});
