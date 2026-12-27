import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import path from 'node:path';

export function openStore(directory){
  mkdirSync(directory,{recursive:true});
  const db=new DatabaseSync(path.join(directory,'twiggy.sqlite'));
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS local_state (name TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, created INTEGER NOT NULL, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS profiles (user_id TEXT PRIMARY KEY REFERENCES users(id), value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS carts (user_id TEXT PRIMARY KEY REFERENCES users(id), value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS user_orders (
      user_id TEXT NOT NULL REFERENCES users(id), id TEXT NOT NULL, created INTEGER NOT NULL,
      value TEXT NOT NULL, PRIMARY KEY(user_id,id));
    CREATE TABLE IF NOT EXISTS tokens (
      digest TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS chat_messages (
      id INTEGER PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
      role TEXT NOT NULL CHECK(role IN ('user','assistant')), text TEXT NOT NULL, created INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS chat_user_id ON chat_messages(user_id,id);
    CREATE INDEX IF NOT EXISTS token_expiry ON tokens(expires);`);
  const read=db.prepare('SELECT value FROM local_state WHERE name = ?');
  const write=db.prepare('INSERT OR REPLACE INTO local_state (name,value) VALUES (?,?)');
  const writeOrder=db.prepare('INSERT OR REPLACE INTO orders (id,created,value) VALUES (?,?,?)');
  const profileRead=db.prepare('SELECT value FROM profiles WHERE user_id=?');
  const cartRead=db.prepare('SELECT value FROM carts WHERE user_id=?');
  const ordersRead=db.prepare('SELECT value FROM user_orders WHERE user_id=? ORDER BY created DESC');
  const profileWrite=db.prepare('INSERT OR REPLACE INTO profiles(user_id,value) VALUES (?,?)');
  const cartWrite=db.prepare('INSERT OR REPLACE INTO carts(user_id,value) VALUES (?,?)');
  const orderWrite=db.prepare('INSERT OR REPLACE INTO user_orders(user_id,id,created,value) VALUES (?,?,?,?)');
  return {
    // Legacy methods preserve the old local database for explicit offline recovery.
    restore(session){
      for(const name of ['profile','cart','lastDish']){const row=read.get(name);if(row)session[name]=JSON.parse(row.value);}
      session.orders=db.prepare('SELECT value FROM orders ORDER BY created DESC').all().map(row=>JSON.parse(row.value));
    },
    save(session){
      db.exec('BEGIN');
      try{
        for(const name of ['profile','cart','lastDish'])write.run(name,JSON.stringify(session[name]??null));
        for(const order of session.orders)writeOrder.run(order.id,order.created,JSON.stringify(order));
        db.exec('COMMIT');
      }catch(error){db.exec('ROLLBACK');throw error;}
    },
    createUser(id,email,hash,profile){
      db.exec('BEGIN');
      try{
        db.prepare('INSERT INTO users VALUES (?,?,?,?)').run(id,email,hash,Date.now());
        profileWrite.run(id,JSON.stringify(profile));cartWrite.run(id,JSON.stringify({items:[],lastDish:null}));
        db.exec('COMMIT');
      }catch(error){db.exec('ROLLBACK');throw error;}
    },
    userByEmail(email){return db.prepare('SELECT id,password_hash FROM users WHERE email=?').get(email);},
    issueToken(digest,userId,expires){
      db.prepare('DELETE FROM tokens WHERE expires<=?').run(Date.now());
      db.prepare('INSERT INTO tokens VALUES (?,?,?)').run(digest,userId,expires);
    },
    tokenUser(digest){return db.prepare('SELECT user_id FROM tokens WHERE digest=? AND expires>?').get(digest,Date.now())?.user_id;},
    revokeToken(digest){db.prepare('DELETE FROM tokens WHERE digest=?').run(digest);},
    appendChat(id,text,reply){
      const insert=db.prepare('INSERT INTO chat_messages(user_id,role,text,created) VALUES (?,?,?,?)');
      db.exec('BEGIN');try{const now=Date.now();insert.run(id,'user',text,now);insert.run(id,'assistant',reply,now);db.exec('COMMIT');}
      catch(error){db.exec('ROLLBACK');throw error;}
    },
    chatHistory(id){return db.prepare('SELECT role,text,created FROM (SELECT id,role,text,created FROM chat_messages WHERE user_id=? ORDER BY id DESC LIMIT 100) ORDER BY id').all(id);},
    loadUser(id){
      const profile=profileRead.get(id);if(!profile)throw Error('Account not found');
      const c=cartRead.get(id),value=c?JSON.parse(c.value):{items:[],lastDish:null};
      return {profile:JSON.parse(profile.value),cart:value.items,lastDish:value.lastDish,
        orders:ordersRead.all(id).map(row=>JSON.parse(row.value)),previews:new Map()};
    },
    saveUser(id,s){
      db.exec('BEGIN');
      try{
        profileWrite.run(id,JSON.stringify(s.profile));
        cartWrite.run(id,JSON.stringify({items:s.cart,lastDish:s.lastDish}));
        for(const o of s.orders)orderWrite.run(id,o.id,o.created,JSON.stringify(o));
        db.exec('COMMIT');
      }catch(error){db.exec('ROLLBACK');throw error;}
    },
    close(){db.close();}
  };
}
