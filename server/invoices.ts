import {z} from 'zod';
import {db,now,uid} from './db';
import {AppError,fail,rowScope,storeScope} from './auth';
import {imageDigest,recognizeInvoice} from './ocr-engine';
import {blankExtraction,blankReview,invoiceReviewSchema,invoiceUnitFactor,normalizeDocumentNumber,reviewIssues,type InvoiceContext,type InvoiceDetail,type InvoiceOCRResult,type InvoicePurchaseContext,type InvoiceReview,type InvoiceScan} from '@/lib/invoice-ocr';
import {managers,num,str,type Row,type User} from '@/lib/types';
import {canRead} from '@/lib/resources';

const id=z.string().min(1).max(100);
function readPermission(user:User,store:string){
 if(!canRead(user.role_id,'invoices'))fail('거래명세서 조회 권한이 없습니다.',403);
 storeScope(user,store);
}
function writePermission(user:User,store:string,existing=false){
 readPermission(user,store);
 if(!managers.includes(user.role_id)&&!(existing&&user.role_id==='hr'))fail('거래명세서 처리 권한이 없습니다.',403);
}
export function invoiceContext(user:User,store:string):InvoiceContext{
 readPermission(user,store);
 const purchases=db().all('SELECT p.id,p.supplier_id,s.name AS supplier_name,p.status,p.created,p.note FROM purchase_orders p JOIN suppliers s ON s.id=p.supplier_id WHERE p.store_id=? ORDER BY p.created DESC',store);
 const suppliers=db().all('SELECT id,name FROM suppliers WHERE store_id=? ORDER BY name',store);
 const ingredients=db().all('SELECT id,name,unit FROM ingredients WHERE store_id=? ORDER BY name',store);
 return {purchases,suppliers,ingredients} as unknown as InvoiceContext;
}
export function invoicePurchase(user:User,store:string,purchaseId:string):InvoicePurchaseContext{
 readPermission(user,store);
 rowScope(user,'purchase_orders',purchaseId,store);
 const purchase=db().one('SELECT p.id,p.supplier_id,s.name supplier_name,p.status,p.created,p.note FROM purchase_orders p JOIN suppliers s ON s.id=p.supplier_id WHERE p.id=?',purchaseId)!;
 const lines=db().all('SELECT p.id,p.ingredient_id,i.name,i.unit,p.quantity,p.unit_cost,p.received FROM purchase_order_items p JOIN ingredients i ON i.id=p.ingredient_id WHERE p.purchase_id=? ORDER BY p.rowid',purchaseId);
 const receipts=db().all("SELECT g.id,g.item_id,g.quantity,g.unit_cost,g.created,l.invoice_id AS linked_invoice_id FROM goods_receipts g LEFT JOIN invoice_receipt_links l ON l.receipt_id=g.id WHERE g.purchase_id=? AND g.store_id=? AND g.quantity>0 AND g.status='확정' ORDER BY g.created DESC",purchaseId,store);
 return {purchase,lines,receipts} as unknown as InvoicePurchaseContext;
}
export function invoiceDetail(user:User,store:string,invoiceId:string):InvoiceDetail{
 readPermission(user,store);
 const invoice=rowScope(user,'invoices',invoiceId,store);
 const detail=db().one('SELECT * FROM invoice_reviews WHERE invoice_id=? AND store_id=?',invoiceId,store);
 const receiptLinks=db().all('SELECT l.line_id AS lineId,l.receipt_id AS receiptId,g.quantity,g.unit_cost AS unitCost,l.mode FROM invoice_receipt_links l JOIN goods_receipts g ON g.id=l.receipt_id WHERE l.invoice_id=? ORDER BY l.created',invoiceId);
 const review=detail?invoiceReviewSchema.parse(JSON.parse(str(detail,'review_json'))):{...blankReview(),reviewedText:str(invoice,'content')};
 const result=detail?.ocr_json?JSON.parse(str(detail,'ocr_json')) as InvoiceOCRResult:null;
 return {id:invoiceId,filename:str(invoice,'filename'),attachment:str(invoice,'attachment'),status:str(invoice,'status'),purchaseId:str(invoice,'purchase_id'),result,review,created:str(invoice,'created'),approvedAt:str(detail??{},'approved_at'),legacyText:result?'':str(invoice,'content'),receiptLinks:receiptLinks as unknown as InvoiceDetail['receiptLinks']};
}
export async function scanInvoice(user:User,store:string,body:Record<string,unknown>):Promise<InvoiceScan>{
 const invoiceId=body.invoice_id?id.parse(body.invoice_id):null;
 writePermission(user,store,Boolean(invoiceId));
 const existing=invoiceId?rowScope(user,'invoices',invoiceId,store):undefined;
 if(existing&&existing.status!=='검수 대기')fail('승인된 거래명세서는 재인식할 수 없습니다.');
 const attachment=existing?str(existing,'attachment'):z.string().max(7_000_000).parse(body.attachment);
 const filename=existing?str(existing,'filename'):z.string().trim().min(1).max(300).parse(body.filename);
 const rotation=z.coerce.number().int().refine(v=>[0,90,180,270].includes(v)).parse(body.rotation??0);
 const hash=imageDigest(attachment);
 let result:InvoiceOCRResult;
 try{result=await recognizeInvoice(attachment,rotation);}
 catch(error){
  if(error instanceof AppError&&error.status<500)throw error;
  if(!(error instanceof AppError))fail('이미지 형식 또는 해상도를 확인하세요.');
  result={rawText:'',confidence:null,method:'인식 실패',rotation,deskew:0,extraction:blankExtraction(),passes:[],warnings:[error.message,'원본을 보관했습니다. 재인식하거나 원본을 보며 실제 값을 직접 입력하세요.']};
 }
 // OCR occurs outside any SQLite write transaction.
 const scanId=uid();
 db().tx(()=>{
  if(invoiceId&&rowScope(user,'invoices',invoiceId,store).status!=='검수 대기')fail('거래명세서 상태가 변경되었습니다.');
  db().insert('invoice_ocr_scans',{id:scanId,store_id:store,user_id:user.id,invoice_id:invoiceId,filename,attachment,image_hash:hash,result_json:JSON.stringify(result),created:now()});
 });
 return {id:scanId,filename,result};
}
type Draft={invoice:Row;detail:Row|undefined;review:InvoiceReview;scan:Row|undefined;purchase:Row;imageHash:string;ocr:InvoiceOCRResult|null};
function draft(user:User,store:string,body:Record<string,unknown>,existingId?:string):Draft{
 writePermission(user,store,Boolean(existingId));
 const existing=existingId?rowScope(user,'invoices',existingId,store):undefined;
 if(existing&&existing.status!=='검수 대기')fail('이미 승인된 거래명세서입니다.');
 const previous=existing?db().one('SELECT * FROM invoice_reviews WHERE invoice_id=?',existingId!):undefined;
 const scan=body.scan_id?rowScope(user,'invoice_ocr_scans',id.parse(body.scan_id),store):undefined;
 if(scan&&(scan.user_id!==user.id||scan.invoice_id!==(existingId??null)))fail('현재 거래명세서에서 실행한 OCR 결과를 선택하세요.',403);
 if(!existing&&!scan)fail('원본 이미지를 등록하고 OCR 인식을 실행하세요.');
 const review=invoiceReviewSchema.parse(body.review);
 const purchaseId=id.parse(body.purchase_id??existing?.purchase_id);
 const purchase=rowScope(user,'purchase_orders',purchaseId,store);
 if(review.supplierId)rowScope(user,'suppliers',review.supplierId,store);
 const attachment=scan?str(scan,'attachment'):str(existing??{},'attachment');
 if(!attachment)fail('원본 이미지가 없습니다.');
 const invoice:Row={id:existingId??uid(),store_id:store,purchase_id:purchaseId,filename:scan?str(scan,'filename'):str(existing??{},'filename'),attachment,content:review.reviewedText,status:'검수 대기',created:existing?.created??now()};
 const ocr=scan?JSON.parse(str(scan,'result_json')) as InvoiceOCRResult:previous?.ocr_json?JSON.parse(str(previous,'ocr_json')) as InvoiceOCRResult:null;
 const imageHash=scan?str(scan,'image_hash'):str(previous??{},'image_hash')||imageDigest(attachment);
 return {invoice,detail:previous,review,scan,purchase,imageHash,ocr};
}
function storeDraft(d:Draft,approved=false){
 const invoiceId=str(d.invoice,'id'),review=d.review,approvedAt=approved?now():'';
 // Keep raw OCR immutable across edits. Only a deliberate re-scan changes it.
 const detail:Row={store_id:d.invoice.store_id,supplier_id:review.supplierId||null,supplier_name:review.supplierName.trim(),transaction_date:review.transactionDate,document_number:review.documentNumber.trim(),document_number_key:normalizeDocumentNumber(review.documentNumber),total_amount:review.totalAmount,confidence:d.ocr?.confidence??null,image_hash:d.imageHash,ocr_json:d.ocr?JSON.stringify(d.ocr):'',review_json:JSON.stringify(review),approved_at:approvedAt};
 const values={purchase_id:d.invoice.purchase_id,filename:d.invoice.filename,attachment:d.invoice.attachment,content:d.invoice.content,status:approved?'승인':'검수 대기'};
 if(db().one('SELECT id FROM invoices WHERE id=?',invoiceId))db().update('invoices',invoiceId,values);
 else db().insert('invoices',{...d.invoice,...values});
 if(d.detail)db().run('UPDATE invoice_reviews SET '+Object.keys(detail).map(key=>key+'=?').join(',')+' WHERE invoice_id=?',...Object.values(detail),invoiceId);
 else db().insert('invoice_reviews',{invoice_id:invoiceId,...detail});
 if(d.scan)db().run('DELETE FROM invoice_ocr_scans WHERE id=?',d.scan.id);
 return {id:invoiceId};
}
export function saveInvoice(user:User,store:string,body:Record<string,unknown>){
 const d=draft(user,store,body,body.id?id.parse(body.id):undefined);
 // Saving a draft does not alter inventory, even if its values are incomplete.
 d.review.confirmed=false;
 return storeDraft(d);
}
const close=(a:number,b:number)=>Math.abs(a-b)<1e-6;
type Receive=(user:User,store:string,body:Record<string,unknown>)=>{id:string};
export function approveInvoice(user:User,store:string,body:Record<string,unknown>,receive:Receive){
 const d=draft(user,store,body,id.parse(body.id)),review=d.review,invoiceId=str(d.invoice,'id');
 const issues=reviewIssues(review);
 if(issues.length)fail(issues.join(' '));
 if(!review.confirmed)fail('원본 이미지와 모든 검수 항목을 대조했는지 확인하세요.');
 if(review.supplierId!==d.purchase.supplier_id)fail('공급업체와 선택한 발주서가 일치하지 않습니다.');
 if(db().one("SELECT invoice_id FROM invoice_reviews WHERE store_id=? AND supplier_id=? AND transaction_date=? AND document_number_key=? AND approved_at<>'' AND invoice_id<>?",store,review.supplierId,review.transactionDate,normalizeDocumentNumber(review.documentNumber),invoiceId))fail('동일 공급업체·거래일자·문서번호의 승인 명세서가 존재합니다.',409);
 if(db().one("SELECT invoice_id FROM invoice_reviews WHERE store_id=? AND image_hash=? AND approved_at<>'' AND invoice_id<>?",store,d.imageHash,invoiceId))fail('이미 승인된 동일 원본 이미지입니다.',409);
 if(!['승인','부분 입고','입고 완료'].includes(str(d.purchase,'status')))fail('승인된 발주서를 연결하세요.');
 const seenReceipts=new Set<string>();
 const link=(lineId:string,receiptId:string,mode:string)=>{
  if(seenReceipts.has(receiptId)||db().one('SELECT id FROM invoice_receipt_links WHERE receipt_id=?',receiptId))fail('이미 다른 품목 또는 명세서에 연결된 입고 이력입니다.',409);
  db().insert('invoice_receipt_links',{id:uid(),invoice_id:invoiceId,line_id:lineId,receipt_id:receiptId,mode,created:now()});
  seenReceipts.add(receiptId);
 };
 // Save the verified document and all links in the caller's single transaction.
 // If any row fails validation or receipt posting, all changes roll back.
 const result=storeDraft(d,true);
 for(const line of review.lines){
  const ingredient=rowScope(user,'ingredients',line.ingredientId,store);
  const item=rowScope(user,'purchase_order_items',line.purchaseItemId,store);
  if(item.purchase_id!==d.purchase.id||item.ingredient_id!==ingredient.id)fail(line.name+'의 식자재와 발주 품목이 일치하지 않습니다.');
  const factor=invoiceUnitFactor(line.unit,str(ingredient,'unit'));
  if(factor===null)fail(line.name+'의 단위를 기준 재고 단위로 환산할 수 없습니다.');
  const quantity=Math.round(line.quantity!*factor*1e6)/1e6,unitCost=line.unitCost!/factor;
  if(quantity<=0)fail(line.name+'의 환산 수량을 확인하세요.');
  if(line.mode==='existing'){
   const receipts=line.receiptIds.map(receiptId=>rowScope(user,'goods_receipts',receiptId,store));
   if(receipts.some(r=>r.item_id!==item.id||r.purchase_id!==d.purchase.id||r.status!=='확정'||num(r,'quantity')<=0))fail(line.name+'의 기존 입고 이력이 발주 품목과 일치하지 않습니다.');
   const receiptQuantity=receipts.reduce((s,r)=>s+num(r,'quantity'),0),receiptAmount=receipts.reduce((s,r)=>s+num(r,'quantity')*num(r,'unit_cost'),0);
   if(!close(receiptQuantity,quantity)||Math.round(receiptAmount)!==line.amount)fail(line.name+'의 기존 입고 수량 또는 금액이 명세서와 일치하지 않습니다.');
   for(const receipt of receipts)link(line.id,str(receipt,'id'),'existing');
  }else{
   if(!managers.includes(user.role_id))fail('신규 입고 확정은 매장 또는 본사 운영 관리자가 처리할 수 있습니다.',403);
   const existing=db().all("SELECT g.* FROM goods_receipts g LEFT JOIN invoice_receipt_links l ON l.receipt_id=g.id WHERE g.item_id=? AND g.status='확정' AND g.quantity>0 AND l.id IS NULL",item.id);
   if(existing.some(r=>close(num(r,'quantity'),quantity)&&Math.round(num(r,'quantity')*num(r,'unit_cost'))===line.amount))fail(line.name+'에 동일 수량·금액의 미연결 입고가 있습니다. 기존 입고 이력을 선택하세요.',409);
   const receipt=receive(user,store,{id:item.id,quantity,unit_cost:unitCost,note:'거래명세서 '+review.documentNumber+' 검수 승인'});
   link(line.id,receipt.id,'new');
  }
 }
 return result;
}
