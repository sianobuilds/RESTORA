import {NextResponse} from 'next/server';
import {z,ZodError} from 'zod';
import PDFDocument from 'pdfkit';
import path from 'node:path';
import {db} from '@/server/db';
import {AppError,authenticate,login,fail,rowScope,storeScope} from '@/server/auth';
import {analytics,list,lookups,mutate,posData,purchaseDetail,stores,transferOptions} from '@/server/service';
import {invoiceContext,invoiceDetail,invoicePurchase,scanInvoice} from '@/server/invoices';
import {resources,canRead,isSelfRole} from '@/lib/resources';
import {dateKey,type Row} from '@/lib/types';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const json=(x:unknown)=>NextResponse.json(x,{headers:{'Cache-Control':'no-store'}});
function error(e:unknown){
 if(e instanceof AppError)return NextResponse.json({error:e.message},{status:e.status});
 if(e instanceof ZodError)return NextResponse.json({error:'입력값을 확인하세요. '+e.issues.map(i=>i.path.join('.')+' '+i.message).join(', ')},{status:400});
 if(e instanceof Error&&/constraint|UNIQUE/i.test(e.message))return NextResponse.json({error:'이미 등록되었거나 연결된 데이터가 있어 처리할 수 없습니다.'},{status:409});
 console.error(e);return NextResponse.json({error:'서버에서 데이터를 처리하지 못했습니다.'},{status:500});
}
const csv=(rows:Row[],fields:{key:string;label:string}[])=>{
 const cell=(v:unknown)=>{let s=String(v??'');if(/^[=+@-]/.test(s)&&typeof v==='string')s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
 return '\uFEFF'+[fields.map(f=>cell(f.label)).join(','),...rows.map(r=>fields.map(f=>cell(r[f.key])).join(','))].join('\r\n');
};
async function pdf(title:string,rows:Row[],fields:{key:string;label:string}[]){
 const doc=new PDFDocument({size:'A4',margin:44,info:{Title:'RESTORA '+title}}),chunks:Buffer[]=[];
 const buffer=new Promise<Buffer>((resolve,reject)=>{doc.on('data',(b:Buffer)=>chunks.push(b));doc.on('end',()=>resolve(Buffer.concat(chunks)));doc.on('error',reject);});
 doc.font(path.join(process.cwd(),'node_modules/pretendard/dist/public/static/Pretendard-Regular.otf'));
 doc.fillColor('#142e45').fontSize(12).text('RESTORA  |  시연용 문서');
 doc.moveDown().fontSize(20).text(title);doc.moveDown();
 for(const row of rows){
  for(const f of fields)doc.fontSize(10).fillColor('#26384a').text(f.label+'  '+String(row[f.key]??''));
  for(const key of ['employer_signature','signature']){
   if(row[key]){
    doc.fontSize(10).text(key==='signature'?'직원 서명':'사용자 서명');
    if(doc.y>620)doc.addPage();
    const x=doc.x,y=doc.y;
    const strokes=JSON.parse(String(row[key])) as number[][][];
    doc.save().translate(x,y).scale(0.55).strokeColor('#1c304c').lineWidth(2);
    for(const stroke of strokes){if(stroke.length){doc.moveTo(stroke[0][0],stroke[0][1]);for(const p of stroke.slice(1))doc.lineTo(p[0],p[1]);doc.stroke();}}
    doc.restore();doc.y=y+110;
   }
  }
  doc.moveDown().strokeColor('#dce3e9').moveTo(44,doc.y).lineTo(550,doc.y).stroke();doc.moveDown();
 }
 doc.end();return new Uint8Array(await buffer);
}
export async function GET(request:Request){
 try{
  const q=new URL(request.url).searchParams,view=q.get('view')??'session';
  if(view==='accounts')return json(db().all("SELECT u.id,u.name,u.role_id,u.store_id,s.name AS store_name FROM users u LEFT JOIN stores s ON u.store_id=s.id WHERE u.employee_id IS NULL OR EXISTS(SELECT 1 FROM employees e WHERE e.id=u.employee_id AND e.status='재직') ORDER BY u.role_id,u.store_id"));
  const u=authenticate(request),store=q.get('store')??u.store_id??'all';
  if(view==='session')return json({user:u,stores:stores(u)});
  if(view==='resource'){
   const key=q.get('resource')??'';
   return json({rows:list(u,key,store),lookups:lookups(u,store)});
  }
  if(view==='lookups')return json(lookups(u,store));
  if(view==='analytics')return json(analytics(u,store,q.get('from')??dateKey(),q.get('to')??dateKey()));
  if(view==='pos')return json(posData(u,store));
  if(view==='purchase_detail')return json(purchaseDetail(u,store,q.get('id')??''));
  if(view==='transfer_options')return json(transferOptions(u,store));
  if(view==='invoice_context')return json(invoiceContext(u,store));
  if(view==='invoice_detail')return json(invoiceDetail(u,store,q.get('id')??''));
  if(view==='invoice_purchase')return json(invoicePurchase(u,store,q.get('id')??''));
  if(view==='invoice_attachment'){if(!canRead(u.role_id,'invoices'))fail('조회 권한이 없습니다.',403);const row=rowScope(u,'invoices',q.get('id')??'',store);return json({attachment:row.attachment});}
  if(view==='export'){
   const key=q.get('resource')??'',format=q.get('format')??'csv',rid=q.get('id');
   let rows:Row[],fields:{key:string;label:string}[],title:string;
   if(key==='analytics'){
    rows=analytics(u,store,q.get('from')??dateKey(),q.get('to')??dateKey()).stores;
    fields=[{key:'name',label:'매장'},{key:'sales',label:'순매출'},{key:'cost',label:'식재료비'},{key:'labor',label:'인건비'},{key:'profit',label:'영업이익'},{key:'purchase',label:'매입 비용'}];title='경영 분석 보고서';
   }else if(key==='receipt'){
    storeScope(u,store);
    if(!['super','operations','manager','pos','hr'].includes(u.role_id))fail('권한이 없습니다.',403);
    const order=rowScope(u,'orders',rid??'',store);
    rows=db().all('SELECT i.name,i.quantity,i.price,i.option_text FROM order_items i WHERE i.order_id=? AND i.status<>?',order.id,'취소');
    rows.push({name:'결제내역',quantity:'',price:db().one('SELECT COALESCE(SUM(amount),0) AS amount FROM payments WHERE order_id=?',order.id)?.amount??0});
    fields=[{key:'name',label:'품목'},{key:'quantity',label:'수량'},{key:'price',label:'금액'},{key:'option_text',label:'옵션'}];title='시연 영수증';
   }else{
    if(!canRead(u.role_id,key))fail('권한이 없습니다.',403);
    rows=rid?[rowScope(u,key,rid,store==='all'?undefined:store)]:list(u,key,store,20000);
    if(resources[key].own&&isSelfRole(u.role_id))rows=rows.filter(r=>r.employee_id===u.employee_id&&(key!=='payroll'||r.status==='확정'));
    if(rid&&!rows.length)fail('조회 권한이 없습니다.',403);
    fields=resources[key].fields;title=resources[key].label;
    const refs=lookups(u,store);
    rows=rows.map(r=>{const result={...r};for(const f of resources[key].fields){if(f.ref)result[f.key]=refs[f.ref]?.find(x=>x.id===r[f.key])?.name??r[f.key];}return result;});
   }
   const body=format==='pdf'?await pdf(title,rows,fields):csv(rows,fields);
   return new Response(body,{headers:{'Content-Type':format==='pdf'?'application/pdf':'text/csv; charset=utf-8','Content-Disposition':`attachment; filename="restora-${key}.${format==='pdf'?'pdf':'csv'}"`,'Cache-Control':'no-store'}});
  }
  fail('조회 경로를 찾을 수 없습니다.',404);
 }catch(e){return error(e);}
}
export async function POST(request:Request){
 try{
  const input=z.object({action:z.string(),store:z.string().default(''),request_id:z.string().max(100).optional(),body:z.record(z.string(),z.unknown()).default({})}).parse(await request.json());
  if(input.action==='login')return json(login(z.string().parse(input.body.id)));
  const u=authenticate(request);
  if(input.action==='invoice_scan')return json(await scanInvoice(u,input.store,input.body));
  if(input.action==='logout'){db().run('DELETE FROM sessions WHERE id=?',request.headers.get('authorization')?.replace(/^Bearer /,'')??'');return json({ok:true});}
  return json(mutate(u,input.store,input.action,input.body,z.string().min(8).parse(input.request_id)));
 }catch(e){return error(e);}
}
