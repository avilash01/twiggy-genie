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
