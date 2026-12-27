import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {openStore} from './storage.js';
import {createSession,add,preview,place} from './server.js';

test('account data persists separately after reopening SQLite',()=>{
  const dir=mkdtempSync(path.join(os.tmpdir(),'twiggy-accounts-'));
  let store;
  try{
    store=openStore(dir);
    const a=createSession({diet:'nonveg'}),b=createSession({city:'Pune'});
    store.createUser('a','a@example.test','test hash',a.profile);
    store.createUser('b','b@example.test','test hash',b.profile);
    add(a,'D0001');const p=preview(a);const order=place(a,p.confirmation_id);
    add(a,'D0002');store.saveUser('a',a);store.saveUser('b',b);
    store.close();store=openStore(dir);
    const restored=store.loadUser('a'),other=store.loadUser('b');
    assert.equal(restored.cart[0].id,'D0002');assert.equal(restored.orders[0].id,order.id);
    assert.equal(other.profile.city,'Pune');assert.deepEqual(other.cart,[]);assert.deepEqual(other.orders,[]);
  }finally{store?.close();rmSync(dir,{recursive:true,force:true});}
});

test('profile, cart and orders survive reopening the local store',()=>{
  const dir=mkdtempSync(path.join(os.tmpdir(),'twiggy-test-'));
  try{
    const original=createSession({diet:'nonveg',city:'Bengaluru'});
    add(original,'D0001');const p=preview(original);const order=place(original,p.confirmation_id);
    add(original,'D0002');
    const first=openStore(dir);first.save(original);first.close();
    const second=openStore(dir),restored=createSession();second.restore(restored);second.close();
    assert.equal(restored.profile.diet,'nonveg');assert.equal(restored.cart[0].id,'D0002');assert.equal(restored.orders[0].id,order.id);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
