import {DatabaseSync} from 'node:sqlite';
import {recognizeInvoice} from '@/server/ocr-engine';
const db=new DatabaseSync('.data/restora.sqlite',{readOnly:true});
try{
 for(const [index,row] of db.prepare('SELECT attachment FROM invoices WHERE length(attachment)>0 ORDER BY created').all().entries()){
  const result=await recognizeInvoice(String(row.attachment));
  console.log(index,JSON.stringify({confidence:result.confidence,method:result.method,fields:result.extraction,warnings:result.warnings,passes:result.passes.map(p=>({method:p.method,confidence:p.confidence,chars:p.characters}))},null,2));
 }
}finally{db.close();}
