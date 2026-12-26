import test from 'node:test';
import assert from 'node:assert/strict';
import {createSession,search,add,cart,preview,place,allowed,dishes,status,coordinatePair,eta,distance,restaurants} from './server.js';
test('search stays in the selected city',()=>{const s=createSession({city:'Mumbai'});assert.ok(search(s).every(r=>r.city==='Mumbai'));});
test('diet and allergen preferences exclude dishes',()=>{const d={veg_type:'veg',jain_friendly:true,allergens:['peanut']};assert.equal(allowed(d,{diet:'jain',allergens:['peanut']}),false);assert.equal(allowed({...d,allergens:[]},{diet:'jain',allergens:[]}),true);});
test('cart preview and order lifecycle',()=>{const s=createSession({diet:'nonveg'});const d=dishes.find(d=>d.restaurant_id==='R001');add(s,d.id);assert.equal(cart(s).items.length,1);const p=preview(s);const o=place(s,p.confirmation_id,p.requires_extra_confirmation);assert.equal(o.status,'PLACED');assert.equal(status({...o,created:Date.now()-61000}).status,'DELIVERED');assert.equal(cart(s).items.length,0);});
test('cart changes require a new preview',()=>{const s=createSession({diet:'nonveg'});const d=dishes.find(d=>d.restaurant_id==='R001');add(s,d.id);const p=preview(s);add(s,d.id);assert.throws(()=>place(s,p.confirmation_id));});

test('delivery coordinates override the city center for ETA',()=>{
  const r=restaurants.find(r=>r.id==='R001'),d=dishes.find(d=>d.restaurant_id===r.id);
  const p=coordinatePair(String(r.lat),String(r.lng));
  assert.equal(distance(r,p.lat,p.lng),0);
  assert.equal(eta(d,r,{city:r.city,...p}),d.prep_minutes+5);
  assert.deepEqual(coordinatePair('',''),{lat:null,lng:null});
  assert.throws(()=>coordinatePair('12',''));
  assert.throws(()=>coordinatePair('91','77'));
});
