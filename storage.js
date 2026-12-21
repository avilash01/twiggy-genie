import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import path from 'node:path';

// Durable storage for the local, single-profile experience.
export function openStore(directory){
  mkdirSync(directory,{recursive:true});
  const db=new DatabaseSync(path.join(directory,'twiggy.sqlite'));
  db.exec(`CREATE TABLE IF NOT EXISTS local_state (name TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, created INTEGER NOT NULL, value TEXT NOT NULL);`);
  const read=db.prepare('SELECT value FROM local_state WHERE name = ?');
  const write=db.prepare('INSERT OR REPLACE INTO local_state (name,value) VALUES (?,?)');
  const writeOrder=db.prepare('INSERT OR REPLACE INTO orders (id,created,value) VALUES (?,?,?)');
  return {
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
    close(){db.close();}
  };
}
