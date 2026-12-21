import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {openStore} from './storage.js';
import {createSession,add,preview,place} from './server.js';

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
