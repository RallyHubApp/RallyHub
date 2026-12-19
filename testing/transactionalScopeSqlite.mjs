import {DatabaseSync} from 'node:sqlite';

// Real SQLite for the runner; no app credentials, remote data or deployment.
// Simulates the single keyed transaction a private deployment must provide.
export function openTransactionalScopeSqlite(filename){
 const db=new DatabaseSync(filename);
 db.exec('PRAGMA busy_timeout=2500; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS rallyhub_scope_state (id TEXT PRIMARY KEY, value TEXT NOT NULL);');
 const select=db.prepare('SELECT value FROM rallyhub_scope_state WHERE id=?');
 const upsert=db.prepare('INSERT INTO rallyhub_scope_state (id,value) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value');
 const read=id=>{const row=select.get(id);return row?JSON.parse(row.value):null};
 return {read,close:()=>db.close(),transact(id,modify){
  db.exec('BEGIN IMMEDIATE');
  try{
   const result=modify(read(id));
   if(result.next)upsert.run(id,JSON.stringify(result.next));
   db.exec('COMMIT');
   return result.value;
  }catch(error){db.exec('ROLLBACK');throw error;}
 }};
}
