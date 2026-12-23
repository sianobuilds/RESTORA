import {z} from 'zod';

export const invoiceUnits=['kg','g','L','ml','EA'] as const;
export type InvoiceUnit=typeof invoiceUnits[number];
export const normalizeName=(value:string)=>value.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu,'');
export const normalizeDocumentNumber=(value:string)=>normalizeName(value);
export function normalizeInvoiceUnit(value:string):string{
 const key=value.normalize('NFKC').trim().toLowerCase().replace(/\s/g,'');
 const units:Record<string,InvoiceUnit>={kg:'kg','킬로그램':'kg','킬로':'kg',g:'g','그램':'g',l:'L','리터':'L',ml:'ml','밀리리터':'ml',ea:'EA','개':'EA','낱개':'EA','pcs':'EA','pc':'EA'};
 return units[key]??value.trim();
}
export function invoiceUnitFactor(from:string,to:string):number|null {
 const source=normalizeInvoiceUnit(from),target=normalizeInvoiceUnit(to);
 if(source===target&&invoiceUnits.includes(source as InvoiceUnit))return 1;
 const mass:Record<string,number>={kg:1000,g:1},volume:Record<string,number>={L:1000,ml:1};
 if(mass[source]&&mass[target])return mass[source]/mass[target];
 if(volume[source]&&volume[target])return volume[source]/volume[target];
 return null;
}
export const isValidInvoiceDate=(value:string)=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const nullableNumber=z.number().finite().nonnegative().max(1e12).nullable();
export const extractedLineSchema=z.object({
 name:z.string().max(500),quantity:nullableNumber,unit:z.string().max(40),unitCost:nullableNumber,amount:nullableNumber,
 confidence:z.number().min(0).max(100).nullable(),sourceLine:z.string().max(2000),quantityText:z.string().max(100),
});
export const invoiceExtractionSchema=z.object({
 supplierName:z.string().max(500),transactionDate:z.string().max(30),documentNumber:z.string().max(200),totalAmount:nullableNumber,
 lines:z.array(extractedLineSchema).max(100),
});
export type ExtractedLine=z.infer<typeof extractedLineSchema>;
export type InvoiceExtraction=z.infer<typeof invoiceExtractionSchema>;
export type OCRPass={method:string;confidence:number;characters:number;rawText:string};
export type InvoiceOCRResult={
 rawText:string;confidence:number|null;method:string;rotation:number;deskew:number;
 extraction:InvoiceExtraction;passes:OCRPass[];warnings:string[];
};
export const reviewLineSchema=extractedLineSchema.extend({
 id:z.string().min(1).max(100),ingredientId:z.string().max(100),purchaseItemId:z.string().max(100),
 mode:z.enum(['','existing','new']),receiptIds:z.array(z.string().min(1).max(100)).max(100),confirmNew:z.boolean(),
});
export const invoiceReviewSchema=z.object({
 supplierName:z.string().max(500),supplierId:z.string().max(100),transactionDate:z.string().max(30),documentNumber:z.string().max(200),totalAmount:nullableNumber,
 reviewedText:z.string().max(100000),lines:z.array(reviewLineSchema).max(100),confirmed:z.boolean(),
});
export type InvoiceReview=z.infer<typeof invoiceReviewSchema>;
export type InvoiceReviewLine=z.infer<typeof reviewLineSchema>;
export const blankExtraction=():InvoiceExtraction=>({supplierName:'',transactionDate:'',documentNumber:'',totalAmount:null,lines:[]});
export const blankLine=(id:string):InvoiceReviewLine=>({id,name:'',quantity:null,unit:'',unitCost:null,amount:null,confidence:null,sourceLine:'',quantityText:'',ingredientId:'',purchaseItemId:'',mode:'',receiptIds:[],confirmNew:false});
export const blankReview=():InvoiceReview=>({supplierName:'',supplierId:'',transactionDate:'',documentNumber:'',totalAmount:null,reviewedText:'',lines:[],confirmed:false});
export function reviewFromOCR(result:InvoiceOCRResult):InvoiceReview{
 const {lines,...fields}=result.extraction;
 return {...fields,supplierId:'',reviewedText:result.rawText,lines:lines.map((line,i)=>({...blankLine('ocr-'+(i+1)),...line})),confirmed:false};
}
export function lineComputedAmount(line:Pick<ExtractedLine,'quantity'|'unitCost'>):number|null{
 return line.quantity!==null&&line.unitCost!==null?Math.round(line.quantity*line.unitCost):null;
}
export function reviewIssues(review:InvoiceReview,requireMatching=true):string[]{
 const errors:string[]=[];
 if(!review.supplierName.trim())errors.push('공급업체명을 입력하세요.');
 if(requireMatching&&!review.supplierId)errors.push('기존 공급업체와 매칭하세요.');
 if(!isValidInvoiceDate(review.transactionDate))errors.push('거래일자를 확인하세요.');
 if(!review.documentNumber.trim())errors.push('문서번호를 입력하세요.');
 if(review.totalAmount===null||!Number.isInteger(review.totalAmount))errors.push('문서 총합을 원 단위로 입력하세요.');
 if(!review.lines.length)errors.push('품목을 한 개 이상 등록하세요.');
 if(new Set(review.lines.map(l=>l.id)).size!==review.lines.length)errors.push('품목 행 식별자가 중복되었습니다.');
 for(const [i,line] of review.lines.entries()){
  const p=(i+1)+'번 품목';
  if(!line.name.trim())errors.push(p+' 품목명을 입력하세요.');
  if(line.quantity===null||line.quantity<=0)errors.push(p+' 수량을 확인하세요.');
  if(!invoiceUnits.includes(normalizeInvoiceUnit(line.unit) as InvoiceUnit))errors.push(p+' 단위를 확인하세요.');
  if(line.unitCost===null||line.amount===null||!Number.isInteger(line.amount))errors.push(p+' 단가와 금액을 입력하세요.');
  else if(lineComputedAmount(line)!==line.amount)errors.push(p+' 수량 × 단가와 금액이 일치하지 않습니다.');
  if(requireMatching){
   if(!line.ingredientId||!line.purchaseItemId)errors.push(p+' 식자재와 발주 품목을 매칭하세요.');
   if(!line.mode)errors.push(p+' 입고 처리 방법을 선택하세요.');
   if(line.mode==='existing'&&!line.receiptIds.length)errors.push(p+' 기존 입고 이력을 선택하세요.');
   if(line.mode==='new'&&!line.confirmNew)errors.push(p+' 실제 신규 입고임을 확인하세요.');
  }
 }
 const sum=review.lines.reduce((acc,line)=>acc+(line.amount??0),0);
 if(review.totalAmount!==null&&review.totalAmount!==sum)errors.push('품목 금액 합계와 문서 총합이 일치하지 않습니다.');
 return errors;
}
export function ocrWarnings(result:Pick<InvoiceOCRResult,'confidence'|'rawText'|'extraction'>):string[]{
 const warnings:string[]=[];
 if(result.confidence===null||result.confidence<75||result.rawText.trim().length<10)warnings.push('OCR 신뢰도가 낮거나 읽을 수 있는 문자가 부족합니다. 원본을 대조하고 필드를 수정하세요.');
 for(const [field,label] of [['supplierName','공급업체'],['transactionDate','거래일자'],['documentNumber','문서번호'],['totalAmount','총합']] as const){
  if(result.extraction[field]===null||result.extraction[field]==='')warnings.push(label+' 자동 인식에 실패했습니다.');
 }
 if(!result.extraction.lines.length)warnings.push('품목 행을 자동 인식하지 못했습니다.');
 if(result.extraction.lines.some(l=>l.confidence!==null&&l.confidence<75))warnings.push('낮은 신뢰도의 품목 행이 있습니다.');
 return warnings;
}

export type InvoiceSupplier={id:string;name:string};
export type InvoiceIngredient={id:string;name:string;unit:string};
export type InvoicePurchase={id:string;supplier_id:string;supplier_name:string;status:string;created:string;note:string};
export type InvoicePurchaseLine={id:string;ingredient_id:string;name:string;unit:string;quantity:number;unit_cost:number;received:number};
export type InvoiceReceipt={id:string;item_id:string;quantity:number;unit_cost:number;created:string;linked_invoice_id:string|null};
export type InvoiceContext={suppliers:InvoiceSupplier[];ingredients:InvoiceIngredient[];purchases:InvoicePurchase[]};
export type InvoicePurchaseContext={purchase:InvoicePurchase;lines:InvoicePurchaseLine[];receipts:InvoiceReceipt[]};
export type InvoiceDetail={id:string;filename:string;attachment:string;status:string;purchaseId:string;result:InvoiceOCRResult|null;review:InvoiceReview;created:string;approvedAt:string;legacyText:string;receiptLinks:{lineId:string;receiptId:string;quantity:number;unitCost:number;mode:string}[]};
export type InvoiceScan={id:string;filename:string;result:InvoiceOCRResult};

/** Exact normalized name matches are suggested only when unique; the reviewer can correct them. */
export function matchInvoiceReview(review:InvoiceReview,context:InvoiceContext,purchase?:InvoicePurchaseContext):InvoiceReview{
 const supplierMatches=context.suppliers.filter(s=>normalizeName(s.name)===normalizeName(review.supplierName));
 const supplierId=review.supplierId||(supplierMatches.length===1?supplierMatches[0].id:'');
 const lines=review.lines.map(line=>{
  const matches=context.ingredients.filter(i=>normalizeName(i.name)===normalizeName(line.name));
  const ingredientId=line.ingredientId||(matches.length===1?matches[0].id:'');
  const candidates=purchase?.lines.filter(p=>p.ingredient_id===ingredientId)??[];
  const purchaseItemId=line.purchaseItemId||(candidates.length===1?candidates[0].id:'');
  const purchaseLine=candidates.find(p=>p.id===purchaseItemId);
  const factor=purchaseLine?invoiceUnitFactor(line.unit,purchaseLine.unit):null;
  const quantity=factor!==null&&line.quantity!==null?line.quantity*factor:null;
  const receipts=purchase?.receipts.filter(r=>r.item_id===purchaseItemId&&!r.linked_invoice_id&&quantity!==null&&Math.abs(r.quantity-quantity)<1e-6&&line.amount!==null&&Math.round(r.quantity*r.unit_cost)===line.amount)??[];
  if(!line.mode&&receipts.length===1)return {...line,ingredientId,purchaseItemId,mode:'existing' as const,receiptIds:[receipts[0].id]};
  return {...line,ingredientId,purchaseItemId};
 });
 return {...review,supplierId,lines};
}
