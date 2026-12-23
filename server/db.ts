import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import type {Row} from '@/lib/types';
import {seed} from './seed';

export const uid=()=>randomUUID();
export const now=()=>new Date().toISOString();
export class Repository {
  constructor(readonly connection:DatabaseSync){}
  all(sql:string,...params:SQLInputValue[]):Row[]{return this.connection.prepare(sql).all(...params) as Row[];}
  one(sql:string,...params:SQLInputValue[]):Row|undefined{return this.connection.prepare(sql).get(...params) as Row|undefined;}
  run(sql:string,...params:SQLInputValue[]){return this.connection.prepare(sql).run(...params);}
  insert(table:string,row:Row){const columns=Object.keys(row);this.run(`INSERT INTO ${table} (${columns.join(',')}) VALUES (${columns.map(()=>'?').join(',')})`,...Object.values(row));}
  update(table:string,id:string,row:Row){const columns=Object.keys(row);if(columns.length)this.run(`UPDATE ${table} SET ${columns.map(c=>c+'=?').join(',')} WHERE id=?`,...Object.values(row),id);}
  tx<T>(fn:()=>T):T{this.connection.exec('BEGIN IMMEDIATE');try{const result=fn();this.connection.exec('COMMIT');return result;}catch(e){this.connection.exec('ROLLBACK');throw e;}}
}
const globalDb=globalThis as typeof globalThis & {restoraRepository?:Repository};
export function db(){
  if(!globalDb.restoraRepository){
    const directory=path.join(process.cwd(),'.data');
    fs.mkdirSync(directory,{recursive:true});
    const connection=new DatabaseSync(path.join(directory,'restora.sqlite'));
    connection.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
    connection.exec(fs.readFileSync(path.join(process.cwd(),'db/schema.sql'),'utf8'));
    const repo=new Repository(connection);
    // Additive schema migration preserves an existing local demonstration database.
    if(!repo.all('PRAGMA table_info(dining_tables)').some(c=>c.name==='active'))connection.exec('ALTER TABLE dining_tables ADD COLUMN active INTEGER NOT NULL DEFAULT 1');
    if(!repo.all('PRAGMA table_info(employees)').some(c=>c.name==='portal_role')){connection.exec("ALTER TABLE employees ADD COLUMN portal_role TEXT NOT NULL DEFAULT '일반 직원'");connection.exec("UPDATE employees SET portal_role=CASE (SELECT role_id FROM users WHERE employee_id=employees.id LIMIT 1) WHEN 'manager' THEN '매장 관리자' WHEN 'pos' THEN 'POS 직원' WHEN 'kitchen' THEN '주방 직원' ELSE '일반 직원' END");}
    if(!repo.all('PRAGMA table_info(invoices)').some(c=>c.name==='attachment'))connection.exec("ALTER TABLE invoices ADD COLUMN attachment TEXT NOT NULL DEFAULT ''");
    repo.tx(()=>{if(!repo.one('SELECT id FROM organizations LIMIT 1'))seed(repo);});
    globalDb.restoraRepository=repo;
  }
  return globalDb.restoraRepository;
}
