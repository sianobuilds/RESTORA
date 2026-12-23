import {z} from 'zod';
import {createHash} from 'node:crypto';
import {db,uid,now} from './db';
import {demoPaymentGateway} from './payment';
import {saveInvoice,approveInvoice} from './invoices';
import {fail,rowScope,storeScope} from './auth';
import {resources,canRead,canWrite,isSelfRole} from '@/lib/resources';
import {dateKey,timeKey,headquarters,managers,people,num,str,type Role,type Row,type User} from '@/lib/types';

const id=z.string().min(1);
const positive=z.coerce.number().finite().positive();
const nonnegative=z.coerce.number().finite().nonnegative();
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>!isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v,'유효한 날짜를 입력하세요.');
const time=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const minutes=(t:string)=>Number(t.slice(0,2))*60+Number(t.slice(3,5));
const allow=(u:User,roles:Role[])=>{if(!roles.includes(u.role_id))fail('처리 권한이 없습니다.',403);};
const operators:Role[]=[...managers,'pos'];
const kitchen:Role[]=[...managers,'kitchen'];
const auditNames:Record<string,string>={open:'영업 시작',close:'영업 마감',order:'주문 전송',ticket:'조리 상태 변경',cancel_order:'주문 취소',move_order:'테이블 이동',discount:'할인 적용',pay:'결제',refund:'환불',stock:'재고 변경',transfer:'재고 이동 요청',transfer_approve:'재고 이동 승인',purchase:'발주 등록',purchase_approve:'발주 검수',receive:'입고·반품',invoice:'명세서 등록',invoice_update:'명세서 검수 저장',invoice_approve:'명세서 승인',clock:'출퇴근',attendance_request:'근태 수정 요청',attendance_decide:'근태 수정 검수',leave:'휴가 신청',leave_decide:'휴가 검수',sign:'계약서 서명',payroll_calculate:'급여 산정',payroll_review:'급여 검수',payroll_finalize:'급여 확정',employee_transfer:'직원 소속 이동'};
const audit=(user:User,store:string,action:string,entity:string,detail:unknown)=>db().insert('audit_logs',{id:uid(),store_id:store,user_id:user.id,action:auditNames[action]??action,entity_id:entity,detail:JSON.stringify(detail,(key,value)=>['attachment','strokes','signature','employer_signature'].includes(key)?'[보관된 문서 데이터]':value),created:now()});
const selectScope=(u:User,store:string)=>store==='all'&&headquarters(u.role_id)?{where:'1=1',args:[] as string[]}:{where:'store_id=?',args:[storeScope(u,store)]};
export function stores(u:User){return headquarters(u.role_id)?db().all('SELECT * FROM stores ORDER BY id'):db().all('SELECT * FROM stores WHERE id=?',u.store_id);}
export function list(u:User,key:string,store:string,limit=15000){
 if(!canRead(u.role_id,key))fail('조회 권한이 없습니다.',403);
 if(key==='stores')return stores(u);
 const scope=selectScope(u,store);
 let where=scope.where;
 const args=scope.args;
 if(resources[key].own&&isSelfRole(u.role_id)){where+=' AND employee_id=?';args.push(u.employee_id??'');if(key==='payroll')where+=" AND status='확정'";}
 if(key==='dining_tables')where+=' AND active=1';
 if(key==='invoices')return db().all(`SELECT i.id,i.store_id,i.purchase_id,i.filename,i.content,i.status,i.created,r.supplier_name,r.transaction_date,r.document_number,r.total_amount,r.confidence,r.approved_at FROM invoices i LEFT JOIN invoice_reviews r ON r.invoice_id=i.id WHERE ${where==='1=1'?'1=1':'i.store_id=?'} ORDER BY i.rowid DESC LIMIT ?`,...args,limit);
 if(key==='attendance'){
  const records=db().all(`SELECT * FROM attendance WHERE ${where} ORDER BY date DESC LIMIT ?`,...args,limit);
  const missing=db().all(`SELECT 'missing-'||id id,store_id,employee_id,date,'' clock_in,'' clock_out,break_minutes,'결근' status FROM shifts WHERE ${where} AND date<? AND NOT EXISTS(SELECT 1 FROM attendance a WHERE a.employee_id=shifts.employee_id AND a.date=shifts.date) ORDER BY date DESC LIMIT ?`,...args,dateKey(),limit);
  return [...records,...missing].map(r=>({...r,hours:r.clock_out?Math.max(0,minutes(str(r,'clock_out'))-minutes(str(r,'clock_in'))-num(r,'break_minutes'))/60:0})).sort((a,b)=>str(b,'date').localeCompare(str(a,'date')));
 }
 if(key==='menu_items')return db().all(`SELECT m.*,COALESCE((SELECT SUM(ri.quantity*i.unit_cost) FROM recipes r JOIN recipe_items ri ON ri.recipe_id=r.id JOIN ingredients i ON i.id=ri.ingredient_id WHERE r.menu_id=m.id),0) AS cost FROM menu_items m WHERE ${where} ORDER BY m.name LIMIT ?`,...args,limit);
 return db().all(`SELECT * FROM ${key} WHERE ${where} ORDER BY rowid DESC LIMIT ?`,...args,limit);
}
export function lookups(u:User,store:string){
 const scoped=selectScope(u,store), result:Record<string,Row[]>={stores:stores(u)};
 const keys=['menu_categories','menu_items','ingredients','recipes','suppliers','floor_plans','dining_tables','employees','purchase_orders','supplier_items','inventory'];
 for(const key of keys){
  if(canRead(u.role_id,key))result[key]=list(u,key,store,5000);
  else if(key==='employees'&&isSelfRole(u.role_id))result[key]=db().all('SELECT id,name,leave_balance,store_id FROM employees WHERE id=?',u.employee_id);
  else if(key==='suppliers'&&u.role_id==='hr')result[key]=db().all('SELECT id,name,store_id FROM suppliers WHERE '+scoped.where,...scoped.args);
 }
 if(result.recipes)result.recipes=result.recipes.map(r=>({...r,name:result.menu_items?.find(m=>m.id===r.menu_id)?.name??r.id}));
 return result;
}
function employee(u:User,store:string,provided?:string){
 if(!isSelfRole(u.role_id)&&!people.includes(u.role_id))fail('인사 처리 권한이 없습니다.',403);
 const emp=isSelfRole(u.role_id)?u.employee_id:provided;
 if(!emp)fail('직원을 선택하세요.');
 return str(rowScope(u,'employees',emp,store),'id');
}
function validateFields(u:User,key:string,store:string,input:unknown,existing?:Row){
 const data=z.record(z.string(),z.unknown()).parse(input);
 const result:Row={};
 for(const field of resources[key].fields){
  if(field.readonly){if(!existing)fail('자동 생성되는 항목입니다.');continue;}
  const v=data[field.key]??field.default??'';
  if(field.type==='number'||field.type==='boolean'){
   const value=z.coerce.number().finite().min(field.min??-1e12).max(field.max??1e12).parse(v);
   if(field.type==='boolean'&&value!==0&&value!==1)fail(field.label+' 값이 올바르지 않습니다.');
   result[field.key]=value;
  }else{
   const value=z.string().max(field.type==='textarea'?100000:500).parse(v).trim();
   if(field.required&&!value)fail(field.label+'을(를) 입력하세요.');
   if(value&&field.type==='date')date.parse(value);
   if(value&&field.type==='time')time.parse(value);
   if(field.options&&!field.options.includes(value))fail(field.label+' 선택값이 올바르지 않습니다.');
   if(field.ref)rowScope(u,field.ref,value,field.ref==='stores'?undefined:store);
   result[field.key]=value;
  }
 }
 return result;
}
function shiftCheck(u:User,store:string,r:Row,exclude=''){
 const emp=str(r,'employee_id'),day=str(r,'date'),start=str(r,'start'),end=str(r,'end');
 employee(u,store,emp);
 if(minutes(end)<=minutes(start)||minutes(end)-minutes(start)<=num(r,'break_minutes'))fail('종료 시간과 휴게시간을 확인하세요.');
 if(db().one('SELECT id FROM shifts WHERE employee_id=? AND date=? AND start<? AND end>? AND id<>?',emp,day,end,start,exclude))fail('중복 근무 일정이 있습니다.');
 if(db().one("SELECT id FROM leave_requests WHERE employee_id=? AND status='승인' AND start<=? AND end>=?",emp,day,day))fail('승인된 휴가 기간입니다.');
}
function saveResource(u:User,store:string,b:Record<string,unknown>){
 const key=id.parse(b.resource);
 if(!canWrite(u.role_id,key))fail('수정 권한이 없습니다.',403);
 const rid=b.id?id.parse(b.id):uid(),existing=b.id?rowScope(u,key,rid,key==='stores'?undefined:store):undefined;
 if(key==='stores'&&!existing&&!['super','operations'].includes(u.role_id))fail('매장 등록 권한이 없습니다.',403);
 const values=validateFields(u,key,store,b.values,existing);
 if(key==='employment_contracts'){
  if(existing?.signature||existing?.employer_signature)fail('서명된 계약서는 새 계약으로 작성해야 합니다.');
  if(str(values,'start')>str(values,'end'))fail('계약 기간을 확인하세요.');
 }
 if(key==='ingredients'&&existing&&existing.unit!==values.unit&&db().one('SELECT id FROM inventory_movements WHERE ingredient_id=? LIMIT 1',rid))fail('재고 이력이 있는 식자재의 기준 단위는 변경할 수 없습니다. 신규 식자재를 등록하세요.');
 if(key==='shifts')shiftCheck(u,store,values,rid);
 if(key==='employees'&&values.left_date&&str(values,'left_date')<str(values,'joined'))fail('퇴사일을 확인하세요.');
 if(key==='dining_tables'&&existing&&db().one("SELECT id FROM orders WHERE table_id=? AND status NOT IN ('결제 완료','취소')",rid)&&values.floor_id!==existing.floor_id)fail('영업 중인 테이블의 구역을 변경할 수 없습니다.');
 if(existing)db().update(key,rid,values);
 else{
  if(key==='stores'){
   db().insert(key,{id:rid,organization_id:'restora',...values});
   db().insert('floor_plans',{id:uid(),store_id:rid,name:'메인 홀'});
   db().insert('payroll_rules',{id:uid(),store_id:rid});
  }else{
   if(['notices','employee_documents'].includes(key))values.created=now();
   db().insert(key,{id:rid,store_id:store,...values});
   if(key==='ingredients')db().insert('inventory',{id:uid(),store_id:store,ingredient_id:rid});
  }
 }
 if(key==='employees'){
  const roleByName:Record<string,string>={'매장 관리자':'manager','POS 직원':'pos','주방 직원':'kitchen','일반 직원':'employee'};
  const portalRole=roleByName[str(values,'portal_role')];
  const account=db().one('SELECT * FROM users WHERE employee_id=?',rid);
  if(account){db().update('users',str(account,'id'),{role_id:portalRole,name:values.name});if(values.status!=='재직')db().run('DELETE FROM sessions WHERE user_id=?',account.id);}
  else db().insert('users',{id:uid(),role_id:portalRole,store_id:store,employee_id:rid,name:values.name});
 }
 audit(u,key==='stores'?rid:store,existing?'수정':'등록',rid,{resource:key,values});
 return {id:rid};
}
function removeResource(u:User,store:string,b:Record<string,unknown>){
 const key=id.parse(b.resource),rid=id.parse(b.id);
 if(!canWrite(u.role_id,key)||!resources[key].allowDelete)fail('삭제 권한이 없습니다.',403);
 rowScope(u,key,rid,store);
 if(key==='menu_items'){db().update(key,rid,{active:0,sold_out:1});}
 else if(key==='dining_tables'){if(db().one("SELECT id FROM orders WHERE table_id=? AND status NOT IN ('결제 완료','취소')",rid))fail('사용 중인 테이블입니다.');db().update(key,rid,{active:0});}
 else{
  if(key==='ingredients'){
   const inv=db().one('SELECT * FROM inventory WHERE ingredient_id=?',rid);
   if(inv&&num(inv,'quantity')!==0)fail('재고가 남아 있는 식자재입니다.');
   db().run('DELETE FROM inventory WHERE ingredient_id=?',rid);
  }
  db().run(`DELETE FROM ${key} WHERE id=?`,rid);
 }
 audit(u,store,'삭제',rid,{resource:key});return {id:rid};
}
function moveStock(u:User,store:string,ingredient:string,quantity:number,kind:string,reference:string,note='',unitCost?:number){
 const ing=rowScope(u,'ingredients',ingredient,store);
 const inv=db().one('SELECT * FROM inventory WHERE ingredient_id=? AND store_id=?',ingredient,store);
 if(!inv)fail('재고 기준정보가 없습니다.');
 const next=Math.round((num(inv,'quantity')+quantity)*1e6)/1e6;
 if(next<0)fail(str(ing,'name')+'의 재고가 부족합니다.');
 db().update('inventory',str(inv,'id'),{quantity:next});
 db().insert('inventory_movements',{id:uid(),store_id:store,ingredient_id:ingredient,quantity,kind,reference,note,unit_cost:unitCost??num(ing,'unit_cost'),created:now()});
}
export function convertQuantity(q:number,from:string,to:string){
 if(from===to)return q;
 const factors:Record<string,number>={kg:1000,g:1,L:1000,ml:1,EA:1};
 const family=(x:string)=>['kg','g'].includes(x)?'mass':['L','ml'].includes(x)?'volume':x;
 if(!factors[from]||!factors[to]||family(from)!==family(to))fail('환산할 수 없는 단위입니다.');
 return q*factors[from]/factors[to];
}
function recalcOrder(orderId:string){
 const order=db().one('SELECT * FROM orders WHERE id=?',orderId)!;
 if(['결제 완료','취소'].includes(str(order,'status')))return;
 const items=db().all('SELECT * FROM order_items WHERE order_id=? AND status<>?',orderId,'취소');
 if(!items.length){db().update('orders',orderId,{status:'취소',closed:now()});return;}
 const state=items.every(i=>i.status==='서빙 완료')?'식사 중':items.every(i=>['조리 완료','서빙 완료'].includes(str(i,'status')))?'결제 대기':items.some(i=>i.status==='조리 중')?'조리 중':'주문 중';
 db().update('orders',orderId,{status:state});
}
function orderTotal(oid:string){const order=db().one('SELECT discount FROM orders WHERE id=?',oid)!;const subtotal=num(db().one("SELECT COALESCE(SUM(price*quantity),0) AS total FROM order_items WHERE order_id=? AND status<>'취소'",oid)!,'total');return Math.max(0,Math.round(subtotal*(1-num(order,'discount')/100)));}
function netPaid(oid:string){return num(db().one('SELECT COALESCE(SUM(p.amount),0)-COALESCE((SELECT SUM(r.amount) FROM refunds r JOIN payments x ON x.id=r.payment_id WHERE x.order_id=?),0) AS net FROM payments p WHERE p.order_id=?',oid,oid)!,'net');}
function submitOrder(u:User,store:string,b:Record<string,unknown>){
 allow(u,operators);
 const input=z.object({table_id:id,order_id:id.optional(),guests:z.coerce.number().int().min(1).max(100).default(1),note:z.string().max(500).default(''),items:z.array(z.object({menu_id:id,quantity:z.coerce.number().int().min(1).max(100),option_ids:z.array(id).default([]),note:z.string().max(500).default('')})).min(1).max(100)}).parse(b);
 if(db().one('SELECT status FROM stores WHERE id=?',store)?.status!=='영업 중')fail('영업을 시작한 후 주문하세요.');
 if(!num(rowScope(u,'dining_tables',input.table_id,store),'active'))fail('비활성 테이블입니다.');
 const existing=db().one("SELECT * FROM orders WHERE table_id=? AND status NOT IN ('결제 완료','취소')",input.table_id);
 const oid=input.order_id??(existing&&str(existing,'id'))??uid();
 if(input.order_id){const o=rowScope(u,'orders',oid,store);if(o.table_id!==input.table_id||['결제 완료','취소'].includes(str(o,'status'))||netPaid(oid)>0)fail('추가 주문할 수 없는 주문입니다.');}
 else if(existing&&netPaid(oid)>0)fail('결제 중인 주문입니다.');
 if(!existing&&!input.order_id){db().insert('orders',{id:oid,store_id:store,table_id:input.table_id,status:'주문 중',created:now(),guests:input.guests,note:input.note});}
 for(const item of input.items){
  const menu=rowScope(u,'menu_items',item.menu_id,store),clock=timeKey();
  const from=str(menu,'available_from'),to=str(menu,'available_to');
  if(!num(menu,'active')||num(menu,'sold_out')||!(from<=to?clock>=from&&clock<=to:clock>=from||clock<=to))fail(str(menu,'name')+'은 현재 판매할 수 없습니다.');
  const options=[...new Set(item.option_ids)].map(x=>rowScope(u,'menu_options',x,store));
  if(options.some(o=>o.menu_id!==menu.id))fail('메뉴 옵션이 일치하지 않습니다.');
  const itemId=uid();db().insert('order_items',{id:itemId,store_id:store,order_id:oid,menu_id:item.menu_id,name:str(menu,'name'),quantity:item.quantity,price:num(menu,'price')+options.reduce((s,o)=>s+num(o,'price'),0),option_text:options.map(o=>str(o,'name')).join(', '),note:item.note,status:'대기'});
  db().insert('kitchen_tickets',{id:uid(),store_id:store,order_id:oid,item_id:itemId,station:str(menu,'station'),status:'대기',created:now()});
 }
 recalcOrder(oid);return {id:oid};
}
function ticketAction(u:User,store:string,b:Record<string,unknown>){
 allow(u,kitchen);
 const t=rowScope(u,'kitchen_tickets',id.parse(b.id),store),item=rowScope(u,'order_items',str(t,'item_id'),store);
 const oid=str(t,'order_id'),status=str(t,'status');
 if(b.priority!==undefined){db().update('kitchen_tickets',str(t,'id'),{priority:z.coerce.number().int().min(0).max(1).parse(b.priority)});return {id:t.id};}
 const next=String(b.status);
 const transitions:Record<string,string>={'대기':'조리 중','조리 중':'조리 완료','조리 완료':'서빙 완료'};
 if(transitions[status]!==next)fail('이미 변경되었거나 올바르지 않은 조리 상태입니다.');
 if(next==='조리 중'){
  const bom=db().all('SELECT ri.*,i.unit_cost FROM recipes r JOIN recipe_items ri ON ri.recipe_id=r.id JOIN ingredients i ON i.id=ri.ingredient_id WHERE r.menu_id=? AND r.store_id=?',item.menu_id,store);
  if(!bom.length)fail('메뉴의 레시피 BOM을 먼저 등록하세요.');
  let cost=0;
  for(const part of bom){const qty=num(part,'quantity')*num(item,'quantity'),ing=str(part,'ingredient_id'),rate=num(part,'unit_cost');moveStock(u,store,ing,-qty,'판매 차감',str(item,'id'),'조리 시작',rate);db().insert('consumption',{id:uid(),store_id:store,item_id:item.id,ingredient_id:ing,quantity:qty,unit_cost:rate});cost+=num(part,'quantity')*rate;}
  db().update('order_items',str(item,'id'),{cost});
 }
 db().update('kitchen_tickets',str(t,'id'),{status:next});db().update('order_items',str(item,'id'),{status:next}); recalcOrder(oid);return {id:t.id};
}
function cancelOrder(u:User,store:string,b:Record<string,unknown>){
 allow(u,operators);
 const o=rowScope(u,'orders',id.parse(b.id),store),oid=str(o,'id');
 if(['결제 완료','취소'].includes(str(o,'status'))||netPaid(oid)>0)fail('결제 취소 후 주문 취소가 가능합니다.');
 const items=db().all("SELECT * FROM order_items WHERE order_id=? AND status<>'취소'",oid);
 if(b.item_id&&!items.some(i=>i.id===b.item_id))fail('취소할 주문 품목을 찾을 수 없습니다.');
 for(const item of items){
  if(b.item_id&&item.id!==b.item_id)continue;
  if(item.status!=='대기'){
   for(const c of db().all('SELECT * FROM consumption WHERE item_id=?',item.id))moveStock(u,store,str(c,'ingredient_id'),0,'조리 후 취소 손실',str(item,'id'),'이미 사용된 수량 '+c.quantity+' (재고 복원 없음)',num(c,'unit_cost'));
  }
  db().update('order_items',str(item,'id'),{status:'취소'});db().run("UPDATE kitchen_tickets SET status='취소' WHERE item_id=?",item.id);
 }
 recalcOrder(oid);return {id:oid};
}
function payment(u:User,store:string,b:Record<string,unknown>){
 allow(u,operators);
 const o=rowScope(u,'orders',id.parse(b.id),store),oid=str(o,'id');
 if(['결제 완료','취소'].includes(str(o,'status')))fail('종료된 주문입니다.');
 if(db().one("SELECT id FROM order_items WHERE order_id=? AND status NOT IN ('조리 완료','서빙 완료','취소')",oid))fail('조리 완료 후 결제하세요.');
 const parts=z.array(z.object({method:z.enum(['카드 시뮬레이션','현금']),amount:positive.refine(Number.isInteger,'원 단위로 입력하세요.')})).max(20).parse(b.parts);
 const total=orderTotal(oid),remaining=total-netPaid(oid),amount=parts.reduce((sum,p)=>sum+p.amount,0);
 if(amount>remaining||(!amount&&remaining>0))fail('결제 금액을 확인하세요.');
 for(const part of parts){const result=demoPaymentGateway.authorize({orderId:oid,...part});db().insert('payments',{id:uid(),store_id:store,order_id:oid,...result,created:now()});}
 if(amount===remaining)db().update('orders',oid,{status:'결제 완료',closed:now()});
 return {id:oid,remaining:remaining-amount};
}
function refund(u:User,store:string,b:Record<string,unknown>){
 allow(u,operators);
 const p=rowScope(u,'payments',id.parse(b.id),store),amount=positive.parse(b.amount),pid=str(p,'id'),kind=z.enum(['결제 취소','환불']).parse(b.kind),note=z.string().min(1).max(500).parse(b.note);
 const refunded=num(db().one('SELECT COALESCE(SUM(amount),0) amount FROM refunds WHERE payment_id=?',pid)!,'amount');
 if(amount>num(p,'amount')-refunded)fail('환불 가능 금액을 초과했습니다.');
 demoPaymentGateway.refund({paymentId:pid,amount,kind});
 db().insert('refunds',{id:uid(),store_id:store,payment_id:pid,amount,kind,note,created:now()});
 db().update('payments',pid,{status:refunded+amount===num(p,'amount')?kind:'부분 환불'});
 if(kind==='결제 취소'){const o=rowScope(u,'orders',str(p,'order_id'),store);if(o.status==='결제 완료'){
   if(db().one("SELECT id FROM orders WHERE table_id=? AND id<>? AND status NOT IN ('결제 완료','취소')",o.table_id,o.id))fail('해당 테이블에 새 주문이 있습니다. 환불을 사용하세요.');
   db().update('orders',str(o,'id'),{status:'결제 대기',closed:''});
 }}
 return {id:pid};
}
function purchase(u:User,store:string,b:Record<string,unknown>){
 allow(u,managers);
 const supplier=id.parse(b.supplier_id);rowScope(u,'suppliers',supplier,store);
 const lines=z.array(z.object({ingredient_id:id,quantity:positive,unit_cost:nonnegative})).min(1).max(100).parse(b.items);
 const pid=uid();db().insert('purchase_orders',{id:pid,store_id:store,supplier_id:supplier,status:'승인 대기',created:now(),note:z.string().max(500).parse(b.note??'')});
 for(const line of lines){rowScope(u,'ingredients',line.ingredient_id,store);if(!db().one('SELECT id FROM supplier_items WHERE supplier_id=? AND ingredient_id=? AND store_id=?',supplier,line.ingredient_id,store))fail('공급업체의 취급 품목을 확인하세요.');db().insert('purchase_order_items',{id:uid(),store_id:store,purchase_id:pid,...line});}
 return {id:pid};
}
function receive(u:User,store:string,b:Record<string,unknown>){
 allow(u,managers);
 const line=rowScope(u,'purchase_order_items',id.parse(b.id),store),po=rowScope(u,'purchase_orders',str(line,'purchase_id'),store);
 const mode=b.mode==='반품'?'반품':'입고',qty=positive.parse(b.quantity),cost=nonnegative.parse(b.unit_cost),note=z.string().max(500).parse(b.note??'');
 if(!['승인','부분 입고','입고 완료'].includes(str(po,'status')))fail('승인된 발주만 입고할 수 있습니다.');
 if(mode==='입고'&&qty>num(line,'quantity')-num(line,'received'))fail('미입고 수량을 초과했습니다.');
 if(mode==='반품'&&qty>num(line,'received'))fail('입고 수량을 초과했습니다.');
 if((cost!==num(line,'unit_cost')||mode==='반품')&&!note.trim())fail('단가 차이 또는 반품 사유를 입력하세요.');
 const signed=mode==='반품'?-qty:qty,rid=uid();
 db().insert('goods_receipts',{id:rid,store_id:store,purchase_id:po.id,item_id:line.id,quantity:signed,unit_cost:cost,status:mode==='반품'?'반품 확정':'확정',created:now(),note});
 moveStock(u,store,str(line,'ingredient_id'),signed,mode,rid,note,cost);
 db().update('purchase_order_items',str(line,'id'),{received:num(line,'received')+signed});
 if(mode==='입고')db().update('ingredients',str(line,'ingredient_id'),{unit_cost:cost});
 const pending=db().one('SELECT id FROM purchase_order_items WHERE purchase_id=? AND received<quantity',po.id);
 db().update('purchase_orders',str(po,'id'),{status:pending?'부분 입고':'입고 완료'});
 return {id:rid};
}
function attendanceStatus(store:string,emp:string,day:string,clockIn:string,clockOut:string){
 const shift=db().one('SELECT * FROM shifts WHERE store_id=? AND employee_id=? AND date=? ORDER BY start LIMIT 1',store,emp,day);
 if(!shift)return '일정 외 근무';
 return [clockIn>str(shift,'start')?'지각':'',clockOut&&clockOut<str(shift,'end')?'조퇴':''].filter(Boolean).join(' · ')||'정상';
}
function daysBetween(start:string,end:string){return Math.round((Date.parse(end)-Date.parse(start))/86400000)+1;}
function payrollCalculate(u:User,store:string,b:Record<string,unknown>){
 allow(u,people);
 const month=z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).parse(b.month),employeeId=b.employee_id?id.parse(b.employee_id):null;
 const rules=db().one('SELECT * FROM payroll_rules WHERE store_id=?',store)!;
 const employees=db().all("SELECT * FROM employees WHERE store_id=? AND status='재직'"+(employeeId?' AND id=?':''),store,...(employeeId?[employeeId]:[]));
 for(const emp of employees){
  const old=db().one('SELECT * FROM payroll WHERE employee_id=? AND month=?',emp.id,month);
  if(old?.status==='확정')continue;
  const atts=db().all("SELECT * FROM attendance WHERE employee_id=? AND date LIKE ? AND clock_out<>''",emp.id,month+'%');
  let hours=0,overtime=0,night=0,holiday=0;
  for(const a of atts){
   const start=minutes(str(a,'clock_in')),end=minutes(str(a,'clock_out')),h=Math.max(0,end-start-num(a,'break_minutes'))/60;
   hours+=h;overtime+=Math.max(0,h-8);night+=Math.max(0,end-Math.max(start,1320))/60+Math.max(0,Math.min(end,360)-start)/60;
   if([0,6].includes(new Date(str(a,'date')+'T12:00:00').getDay()))holiday+=h;
  }
  const hourly=emp.pay_type==='월급제'?num(emp,'wage')/209:num(emp,'wage'),base=Math.round(emp.pay_type==='월급제'?num(emp,'wage'):hours*hourly);
  const allowance=Math.round(hourly*(overtime*(num(rules,'overtime')-(emp.pay_type==='시급제'?1:0))+night*num(rules,'night')+holiday*num(rules,'holiday'))+nonnegative.parse(b.allowance??0));
  const deduction=Math.round((base+allowance)*num(rules,'deduction')/100+nonnegative.parse(b.deduction??0));
  const values={hours,overtime_hours:overtime,night_hours:night,holiday_hours:holiday,base,allowance,deduction,net:base+allowance-deduction,status:'검수 대기'};
  if(old)db().update('payroll',str(old,'id'),values);else db().insert('payroll',{id:uid(),store_id:store,employee_id:emp.id,month,...values});
 }
 return {count:employees.length};
}
function signContract(u:User,store:string,b:Record<string,unknown>){
 const contract=rowScope(u,'employment_contracts',id.parse(b.id),store);
 const employer=b.side==='employer';
 if(employer)allow(u,people);else if(contract.employee_id!==u.employee_id)fail('본인의 계약서만 서명할 수 있습니다.',403);
 const key=employer?'employer_signature':'signature';
 if(contract[key])fail('이미 서명한 계약서입니다.');
 const strokes=z.array(z.array(z.tuple([z.number().min(0).max(600),z.number().min(0).max(180)])).min(1)).min(1).max(80).parse(b.strokes);
 const count=strokes.reduce((s,x)=>s+x.length,0),distance=strokes.reduce((s,x)=>s+x.slice(1).reduce((d,p,i)=>d+Math.abs(p[0]-x[i][0])+Math.abs(p[1]-x[i][1]),0),0);
 if(count>2500||distance<15)fail('서명을 직접 그려주세요.');
 const signed=Boolean(contract[employer?'signature':'employer_signature']);
 db().update('employment_contracts',str(contract,'id'),{[key]:JSON.stringify(strokes),status:signed?'서명 완료':'서명 대기',signed_at:signed?now():''});
 return {id:contract.id};
}
function processAction(u:User,store:string,action:string,b:Record<string,unknown>):unknown{
 switch(action){
 case 'save':return saveResource(u,store,b);
 case 'delete':return removeResource(u,store,b);
 case 'open':{
  allow(u,managers);db().update('stores',store,{status:'영업 중'});return {id:store};
 }
 case 'close':{
  allow(u,managers);
  if(db().one("SELECT id FROM orders WHERE store_id=? AND status NOT IN ('결제 완료','취소')",store))fail('미결제 주문을 처리하세요.');
  const date=dateKey(),stats=salesFor(store,date,date),existing=db().one('SELECT id FROM daily_closings WHERE store_id=? AND date=?',store,date);
  const values={sales:num(stats,'sales'),orders:num(stats,'orders'),created:now()};
  if(existing)db().update('daily_closings',str(existing,'id'),values);else db().insert('daily_closings',{id:uid(),store_id:store,date,...values});
  db().update('stores',store,{status:'마감'});return {id:store};
 }
 case 'order':return submitOrder(u,store,b);
 case 'ticket':return ticketAction(u,store,b);
 case 'cancel_order':return cancelOrder(u,store,b);
 case 'move_order':{
  allow(u,operators);const o=rowScope(u,'orders',id.parse(b.id),store),table=id.parse(b.table_id);if(!num(rowScope(u,'dining_tables',table,store),'active'))fail('비활성 테이블입니다.');
  if(['결제 완료','취소'].includes(str(o,'status'))||db().one("SELECT id FROM orders WHERE table_id=? AND status NOT IN ('결제 완료','취소')",table))fail('이동할 수 없는 테이블입니다.');
  db().update('orders',str(o,'id'),{table_id:table});return {id:o.id};
 }
 case 'discount':{
  allow(u,operators);const o=rowScope(u,'orders',id.parse(b.id),store);
  if(netPaid(str(o,'id'))>0||['결제 완료','취소'].includes(str(o,'status')))fail('결제된 주문은 할인을 변경할 수 없습니다.');
  const policy=rowScope(u,'discounts',id.parse(b.policy_id),store);
  if(!num(policy,'active'))fail('비활성 할인 정책입니다.');
  db().update('orders',str(o,'id'),{discount:num(policy,'rate')});return {id:o.id};
 }
 case 'pay':return payment(u,store,b);
 case 'refund':return refund(u,store,b);
 case 'stock':{
  allow(u,managers);const ingredient=id.parse(b.ingredient_id),ing=rowScope(u,'ingredients',ingredient,store),kind=z.enum(['수동 입고','출고','폐기','재고 실사','재고 조정']).parse(b.kind),quantity=nonnegative.parse(b.quantity),unit=z.string().parse(b.unit??ing.unit),q=convertQuantity(quantity,unit,str(ing,'unit')),note=z.string().min(1).max(500).parse(b.note);
  const inv=db().one('SELECT * FROM inventory WHERE ingredient_id=?',ingredient)!;
  const delta=kind==='재고 실사'||kind==='재고 조정'?q-num(inv,'quantity'):['출고','폐기'].includes(kind)?-q:q;
  moveStock(u,store,ingredient,delta,kind,uid(),note);return {id:ingredient};
 }
 case 'transfer':{
  allow(u,managers);const dest=id.parse(b.destination_id),source=id.parse(b.ingredient_id),target=id.parse(b.destination_ingredient_id);
  const ing=rowScope(u,'ingredients',source,store),other=db().one('SELECT * FROM ingredients WHERE id=? AND store_id=?',target,dest);
  if(dest===store||!other||other.name!==ing.name||other.unit!==ing.unit)fail('동일 식자재 및 기준 단위의 다른 매장을 선택하세요.');
  const tid=uid();db().insert('stock_transfers',{id:tid,store_id:store,destination_id:dest,ingredient_id:source,destination_ingredient_id:target,quantity:positive.parse(b.quantity),created:now()});return {id:tid};
 }
 case 'transfer_approve':{
  allow(u,['super','operations']);const tr=rowScope(u,'stock_transfers',id.parse(b.id),store);
  if(tr.status!=='승인 대기')fail('처리된 이동 요청입니다.');
  moveStock(u,store,str(tr,'ingredient_id'),-num(tr,'quantity'),'매장 이동 출고',str(tr,'id'));
  moveStock(u,str(tr,'destination_id'),str(tr,'destination_ingredient_id'),num(tr,'quantity'),'매장 이동 입고',str(tr,'id'));
  db().update('stock_transfers',str(tr,'id'),{status:'승인'});return {id:tr.id};
 }
 case 'purchase':return purchase(u,store,b);
 case 'purchase_approve':{
  allow(u,['super','operations']);const po=rowScope(u,'purchase_orders',id.parse(b.id),store);if(po.status!=='승인 대기')fail('처리된 발주입니다.');
  db().update('purchase_orders',str(po,'id'),{status:b.approve===false?'반려':'승인'});return {id:po.id};
 }
 case 'receive':return receive(u,store,b);
 case 'invoice':return saveInvoice(u,store,b);
 case 'invoice_update':return saveInvoice(u,store,b);
 case 'invoice_approve':return approveInvoice(u,store,b,receive);
 case 'employee_transfer':{
  allow(u,['super','hr']);const emp=rowScope(u,'employees',id.parse(b.id),store),destination=storeScope(u,id.parse(b.destination_id));
  if(destination===store)fail('다른 매장을 선택하세요.');
  db().update('employees',str(emp,'id'),{store_id:destination});
  db().run('UPDATE users SET store_id=? WHERE employee_id=?',destination,emp.id);
  db().run('UPDATE shifts SET store_id=? WHERE employee_id=? AND date>=?',destination,emp.id,dateKey());
  db().run('DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE employee_id=?)',emp.id);
  audit(u,destination,'인사 이동',str(emp,'id'),{from:store,to:destination});
  return {id:emp.id};
 }
 case 'clock':{
  const emp=employee(u,store,b.employee_id as string|undefined),day=dateKey(),clock=timeKey(),existing=db().one('SELECT * FROM attendance WHERE employee_id=? AND date=?',emp,day);
  if(b.type==='in'){
   if(existing)fail('오늘 이미 출근 기록이 있습니다.');
   const rid=uid();db().insert('attendance',{id:rid,store_id:store,employee_id:emp,date:day,clock_in:clock,status:attendanceStatus(store,emp,day,clock,'')});return {id:rid};
  }
  if(!existing||existing.clock_out)fail('퇴근 처리할 출근 기록이 없습니다.');
  if(clock<=str(existing,'clock_in'))fail('출근 이후 퇴근해 주세요.');
  const breakMinutes=z.coerce.number().int().min(0).max(minutes(clock)-minutes(str(existing,'clock_in'))).parse(b.break_minutes??0);
  db().update('attendance',str(existing,'id'),{clock_out:clock,break_minutes:breakMinutes,status:attendanceStatus(store,emp,day,str(existing,'clock_in'),clock)});return {id:existing.id};
 }
 case 'attendance_request':{
  const emp=employee(u,store,b.employee_id as string|undefined),day=date.parse(b.date),clock_in=time.parse(b.clock_in),clock_out=time.parse(b.clock_out);
  if(clock_in>=clock_out)fail('출퇴근 시간을 확인하세요.');
  const rid=uid();db().insert('attendance_requests',{id:rid,store_id:store,employee_id:emp,date:day,clock_in,clock_out,reason:z.string().min(1).max(500).parse(b.reason)});return {id:rid};
 }
 case 'attendance_decide':{
  allow(u,people);const r=rowScope(u,'attendance_requests',id.parse(b.id),store);if(r.status!=='승인 대기')fail('이미 처리된 요청입니다.');
  if(b.approve!==false){
   const old=db().one('SELECT * FROM attendance WHERE employee_id=? AND date=?',r.employee_id,r.date);
   const values={clock_in:r.clock_in,clock_out:r.clock_out,status:attendanceStatus(store,str(r,'employee_id'),str(r,'date'),str(r,'clock_in'),str(r,'clock_out'))};
   if(old)db().update('attendance',str(old,'id'),values);else db().insert('attendance',{id:uid(),store_id:store,employee_id:r.employee_id,date:r.date,...values});
  }
  db().update('attendance_requests',str(r,'id'),{status:b.approve===false?'반려':'승인'});return {id:r.id};
 }
 case 'leave':{
  const emp=employee(u,store,b.employee_id as string|undefined),start=date.parse(b.start),end=date.parse(b.end),days=daysBetween(start,end);
  if(days<1||days>365)fail('휴가 기간을 확인하세요.');
  const e=rowScope(u,'employees',emp,store);
  if(num(e,'leave_balance')<days)fail('잔여 휴가가 부족합니다.');
  if(db().one("SELECT id FROM leave_requests WHERE employee_id=? AND status<>'반려' AND start<=? AND end>=?",emp,end,start))fail('중복 휴가 기간입니다.');
  const rid=uid();db().insert('leave_requests',{id:rid,store_id:store,employee_id:emp,start,end,reason:z.string().min(1).max(500).parse(b.reason)});return {id:rid};
 }
 case 'leave_decide':{
  allow(u,people);const r=rowScope(u,'leave_requests',id.parse(b.id),store);if(r.status!=='승인 대기')fail('이미 처리된 요청입니다.');
  if(b.approve!==false){
   const emp=rowScope(u,'employees',str(r,'employee_id'),store),days=daysBetween(str(r,'start'),str(r,'end'));
   if(num(emp,'leave_balance')<days)fail('잔여 휴가가 부족합니다.');
   db().update('employees',str(emp,'id'),{leave_balance:num(emp,'leave_balance')-days});
   db().run('DELETE FROM shifts WHERE employee_id=? AND date BETWEEN ? AND ?',emp.id,r.start,r.end);
  }
  db().update('leave_requests',str(r,'id'),{status:b.approve===false?'반려':'승인'});return {id:r.id};
 }
 case 'sign':return signContract(u,store,b);
 case 'payroll_calculate':return payrollCalculate(u,store,b);
 case 'payroll_review':{
  allow(u,people);const p=rowScope(u,'payroll',id.parse(b.id),store);if(p.status!=='검수 대기')fail('검수 대기 상태가 아닙니다.');
  db().update('payroll',str(p,'id'),{status:'검수 완료'});return {id:p.id};
 }
 case 'payroll_finalize':{
  allow(u,people);const p=rowScope(u,'payroll',id.parse(b.id),store);if(p.status!=='검수 완료')fail('검수 완료 후 확정할 수 있습니다.');
  db().update('payroll',str(p,'id'),{status:'확정',finalized:now()});return {id:p.id};
 }
 default:fail('등록되지 않은 작업입니다.',404);
 }
}
export function mutate(u:User,store:string,action:string,body:Record<string,unknown>,requestId:string){
 const createStore=action==='save'&&body.resource==='stores'&&!body.id;
 if(!createStore)storeScope(u,store);
 return db().tx(()=>{
  const key=u.id+':'+requestId,digest=createHash('sha256').update(JSON.stringify([store,action,body])).digest('hex');
  const previous=db().one('SELECT * FROM requests WHERE id=?',key);
  if(previous){if(previous.action!==digest)fail('동일 요청 식별자가 다른 데이터에 사용되었습니다.');return JSON.parse(str(previous,'result'));}
  const result=processAction(u,store,action,body);
  if(!['save','delete'].includes(action))audit(u,store,action,String((result as {id?:unknown})?.id??''),body);
  db().insert('requests',{id:key,user_id:u.id,action:digest,result:JSON.stringify(result),created:now()});return result;
 });
}
const localDate=(col:string)=>`date(${col},'+9 hours')`;
function salesFor(store:string,from:string,to:string){
 const p=store==='all'?'1=1':'store_id=?',args=store==='all'?[]:[store];
 const paid=db().one(`SELECT COALESCE(SUM(amount),0) amount FROM payments WHERE ${p} AND ${localDate('created')} BETWEEN ? AND ?`,...args,from,to)!;
 const refunded=db().one(`SELECT COALESCE(SUM(amount),0) amount FROM refunds WHERE ${p} AND ${localDate('created')} BETWEEN ? AND ?`,...args,from,to)!;
 const orders=db().one(`SELECT COUNT(*) n FROM orders WHERE ${p} AND status<>'취소' AND ${localDate('created')} BETWEEN ? AND ?`,...args,from,to)!;
 return {sales:num(paid,'amount')-num(refunded,'amount'),orders:num(orders,'n')};
}
export function analytics(u:User,store:string,from:string,to:string){
 allow(u,['super','operations','hr','manager']);date.parse(from);date.parse(to);if(from>to||daysBetween(from,to)>366)fail('조회 기간을 확인하세요.');
 if(store!=='all'||!headquarters(u.role_id))storeScope(u,store);
 const locations=stores(u).filter(s=>store==='all'||s.id===store),rows:Row[]=[],trend:Row[]=[],previousTrend:Row[]=[],hourly:Row[]=[],menu:Row[]=[],suppliers:Row[]=[];
 const rangeDays=daysBetween(from,to);const shiftDate=(date:string,days:number)=>new Date(Date.parse(date)+days*86400000).toISOString().slice(0,10);const previousFrom=shiftDate(from,-rangeDays),previousTo=shiftDate(from,-1);
 for(const loc of locations){
  const sid=str(loc,'id'),sales=salesFor(sid,from,to);
  const cost=num(db().one(`SELECT COALESCE(SUM(c.quantity*c.unit_cost),0) AS amount FROM consumption c JOIN order_items i ON i.id=c.item_id JOIN orders o ON o.id=i.order_id WHERE c.store_id=? AND ${localDate('o.created')} BETWEEN ? AND ?`,sid,from,to)!,'amount');
  const a=db().all("SELECT a.*,e.wage,e.pay_type FROM attendance a JOIN employees e ON e.id=a.employee_id WHERE a.store_id=? AND a.date BETWEEN ? AND ? AND a.clock_out<>''",sid,from,to);
  const hours=a.reduce((s,r)=>s+Math.max(0,minutes(str(r,'clock_out'))-minutes(str(r,'clock_in'))-num(r,'break_minutes'))/60,0);
  const finalized=db().all("SELECT employee_id,month,hours,base,allowance FROM payroll WHERE store_id=? AND status='확정' AND month BETWEEN ? AND ?",sid,from.slice(0,7),to.slice(0,7));
  const grossRate=new Map(finalized.filter(p=>num(p,'hours')>0).map(p=>[str(p,'employee_id')+str(p,'month'),(num(p,'base')+num(p,'allowance'))/num(p,'hours')]));
  const labor=a.reduce((s,r)=>s+Math.max(0,minutes(str(r,'clock_out'))-minutes(str(r,'clock_in'))-num(r,'break_minutes'))/60*(grossRate.get(str(r,'employee_id')+str(r,'date').slice(0,7))??(r.pay_type==='월급제'?num(r,'wage')/209:num(r,'wage'))),0);
  const purchase=num(db().one(`SELECT COALESCE(SUM(quantity*unit_cost),0) amount FROM goods_receipts WHERE store_id=? AND ${localDate('created')} BETWEEN ? AND ?`,sid,from,to)!,'amount');
  const disposal=num(db().one(`SELECT COALESCE(SUM(-quantity*unit_cost),0) amount FROM inventory_movements WHERE store_id=? AND kind='폐기' AND ${localDate('created')} BETWEEN ? AND ?`,sid,from,to)!,'amount');
  const waste=disposal+num(db().one(`SELECT COALESCE(SUM(c.quantity*c.unit_cost),0) amount FROM consumption c JOIN order_items i ON i.id=c.item_id JOIN orders o ON o.id=i.order_id WHERE c.store_id=? AND i.status='취소' AND ${localDate('o.created')} BETWEEN ? AND ?`,sid,from,to)!,'amount');
  const low=num(db().one('SELECT COUNT(*) n FROM inventory WHERE store_id=? AND quantity<safety',sid)!,'n'),employees=num(db().one("SELECT COUNT(*) n FROM employees WHERE store_id=? AND status='재직'",sid)!,'n'),present=num(db().one("SELECT COUNT(*) n FROM attendance WHERE store_id=? AND date=? AND clock_out=''",sid,dateKey())!,'n'),tables=num(db().one('SELECT COUNT(*) n FROM dining_tables WHERE store_id=? AND active=1',sid)!,'n');
  const fixed=num(loc,'rent')*daysBetween(from,to)/30,guests=num(db().one(`SELECT COALESCE(SUM(guests),0) n FROM orders WHERE store_id=? AND status='결제 완료' AND ${localDate('closed')} BETWEEN ? AND ?`,sid,from,to)!,'n');
  rows.push({...loc,...sales,cost,labor,purchase,waste,hours,low,employees,present,fixed,profit:sales.sales-cost-labor-fixed-disposal,achievement:num(loc,'target')?sales.sales/(num(loc,'target')*daysBetween(from,to))*100:0,average:guests?sales.sales/guests:0,turnover:tables?sales.orders/tables/daysBetween(from,to):0,labor_sales:hours?sales.sales/hours:0,prime:cost+labor});
  trend.push(...db().all(`SELECT d AS date,SUM(amount) AS sales FROM (SELECT ${localDate('created')} d,amount FROM payments WHERE store_id=? UNION ALL SELECT ${localDate('created')} d,-amount FROM refunds WHERE store_id=?) WHERE d BETWEEN ? AND ? GROUP BY d`,sid,sid,from,to));
  previousTrend.push(...db().all(`SELECT d AS date,SUM(amount) AS sales FROM (SELECT ${localDate('created')} d,amount FROM payments WHERE store_id=? UNION ALL SELECT ${localDate('created')} d,-amount FROM refunds WHERE store_id=?) WHERE d BETWEEN ? AND ? GROUP BY d`,sid,sid,previousFrom,previousTo));
  hourly.push(...db().all(`SELECT strftime('%H',created,'+9 hours') AS hour,SUM(amount) AS sales FROM (SELECT created,amount FROM payments WHERE store_id=? UNION ALL SELECT created,-amount FROM refunds WHERE store_id=?) WHERE ${localDate('created')} BETWEEN ? AND ? GROUP BY hour`,sid,sid,from,to));
  menu.push(...db().all(`SELECT i.menu_id AS id,i.name,SUM(i.quantity) quantity,SUM(CASE WHEN totals.subtotal>0 THEN i.quantity*i.price/totals.subtotal*MAX(0,COALESCE((SELECT SUM(amount) FROM payments WHERE order_id=o.id),0)-COALESCE((SELECT SUM(r.amount) FROM refunds r JOIN payments p ON p.id=r.payment_id WHERE p.order_id=o.id),0)) ELSE 0 END) sales,SUM(i.quantity*i.cost) cost FROM order_items i JOIN orders o ON o.id=i.order_id JOIN (SELECT order_id,SUM(quantity*price) subtotal FROM order_items WHERE status<>'취소' GROUP BY order_id) totals ON totals.order_id=o.id WHERE i.store_id=? AND i.status<>'취소' AND o.status='결제 완료' AND ${localDate('o.closed')} BETWEEN ? AND ? GROUP BY i.menu_id,i.name`,sid,from,to));
  suppliers.push(...db().all(`SELECT s.name,SUM(g.quantity*g.unit_cost) amount FROM goods_receipts g JOIN purchase_orders p ON p.id=g.purchase_id JOIN suppliers s ON s.id=p.supplier_id WHERE g.store_id=? AND ${localDate('g.created')} BETWEEN ? AND ? GROUP BY s.name`,sid,from,to));
 }
 const combine=(data:Row[],key:string,value:string)=>Object.entries(data.reduce<Record<string,number>>((out,r)=>{const k=str(r,key);out[k]=(out[k]??0)+num(r,value);return out;},{})).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>({[key]:k,[value]:v}));
 const currentDays=new Map(combine(trend,'date','sales').map(r=>[r.date,r.sales])),priorDays=new Map(combine(previousTrend,'date','sales').map(r=>[shiftDate(String(r.date),rangeDays),r.sales]));
 const compared=Array.from({length:rangeDays},(_,index)=>{const date=shiftDate(from,index);return {date,sales:currentDays.get(date)??0,previous:priorDays.get(date)??0};});
 return {stores:rows,trend:compared,hourly:combine(hourly,'hour','sales'),menu:menu.sort((a,b)=>num(b,'sales')-num(a,'sales')),suppliers:combine(suppliers,'name','amount'),from,to};
}
export function posData(u:User,store:string){
 allow(u,[...operators,'kitchen']);storeScope(u,store);
 const orders=db().all("SELECT * FROM orders WHERE store_id=? AND status NOT IN ('결제 완료','취소') ORDER BY created",store);
 const items=db().all("SELECT i.* FROM order_items i JOIN orders o ON o.id=i.order_id WHERE i.store_id=? AND o.status NOT IN ('결제 완료','취소')",store);
 const tickets=db().all("SELECT t.*,i.name,i.quantity,i.note,i.option_text,o.table_id,o.note AS order_note,d.name AS table_name FROM kitchen_tickets t JOIN order_items i ON i.id=t.item_id JOIN orders o ON o.id=t.order_id JOIN dining_tables d ON d.id=o.table_id WHERE t.store_id=? AND t.status NOT IN ('서빙 완료','취소') AND o.status NOT IN ('결제 완료','취소') ORDER BY t.priority DESC,t.created",store);
 if(u.role_id==='kitchen')return {tickets};
 return {store:db().one('SELECT * FROM stores WHERE id=?',store),tables:list(u,'dining_tables',store),floors:list(u,'floor_plans',store),categories:list(u,'menu_categories',store),menus:list(u,'menu_items',store),options:list(u,'menu_options',store),discounts:list(u,'discounts',store),orders:orders.map(o=>({...o,total:orderTotal(str(o,'id')),paid:netPaid(str(o,'id'))})),items,tickets};
}
export function purchaseDetail(u:User,store:string,purchaseId:string){
 if(!canRead(u.role_id,'purchase_orders'))fail('조회 권한이 없습니다.',403);rowScope(u,'purchase_orders',purchaseId,store);
 return db().all('SELECT p.*,i.name,i.unit FROM purchase_order_items p JOIN ingredients i ON i.id=p.ingredient_id WHERE p.purchase_id=?',purchaseId);
}
export function transferOptions(u:User,store:string){storeScope(u,store);allow(u,managers);return db().all('SELECT i.id,i.name,i.unit,i.store_id,s.name AS store_name FROM ingredients i JOIN stores s ON s.id=i.store_id WHERE i.store_id<>? AND EXISTS(SELECT 1 FROM ingredients own WHERE own.store_id=? AND own.name=i.name AND own.unit=i.unit)',store,store);}
