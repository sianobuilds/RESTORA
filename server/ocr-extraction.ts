import {blankExtraction,isValidInvoiceDate,lineComputedAmount,normalizeInvoiceUnit,normalizeName,type ExtractedLine,type InvoiceExtraction} from '@/lib/invoice-ocr';
export type OCRWord={text:string;confidence:number;bbox:{x0:number;y0:number;x1:number;y1:number}};
export type OCRLine={text:string;confidence:number;words:OCRWord[]};
export type OCRLineCandidate=ExtractedLine & {quantityBox?:OCRWord['bbox']};
export type ExtractionCandidate=Omit<InvoiceExtraction,'lines'>&{lines:OCRLineCandidate[]};
const numberPattern=/\d+(?:[,.]\d+)*/g;
function readNumber(value:string):number|null{
 const n=Number(value.replace(/,/g,'').trim());
 return value.trim()&&Number.isFinite(n)&&n>=0?n:null;
}
const clean=(value:string)=>value.normalize('NFKC').replace(/[|｜]/g,' ').trim();
function readDate(text:string){
 const m=text.match(/(20\d{2})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})/);
 if(!m)return '';
 const v=m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0');
 return isValidInvoiceDate(v)?v:'';
}
function documentNumber(text:string){
 const label=text.match(/(?:문\s*서\s*번\s*호|명\s*세\s*서\s*번\s*호|전\s*표\s*번\s*호|document\s*(?:no\.?|number)|invoice\s*(?:no\.?|number|#))\s*[:：]?\s*([a-z0-9][a-z0-9\s_\-/]{2,60})/i);
 if(label){
  const number=label[1].split(/\s{3,}/)[0].trim().replace(/\s*-\s*/g,'-');
  if(number&&!readDate(number))return number;
 }
 // A hyphenated alphanumeric document identifier is distinct from the date field.
 const fallback=text.match(/\b[A-Z]{1,6}\s*-\s*\d{4,}\s*-\s*[A-Z0-9]{1,12}\b/i);
 return fallback?fallback[0].replace(/\s/g,''):'';
}
function supplierName(lines:OCRLine[]){
 for(const line of lines){
  const normalized=clean(line.text);
  const match=normalized.match(/(?:공\s*급\s*업\s*체|공\s*급\s*자|거\s*래\s*처|상\s*호|supplier)\s*[:：]?\s*(.*)/i);
  if(match){
   const name=match[1].split(/공\s*급\s*받\s*[는은]\s*자|수\s*신\s*(?:자|처)|납\s*품\s*처|사업자|문서번호|거래일자|\s{3,}/)[0].replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N})]+$/gu,'').trim();
   if(name&&name.length<=100)return name;
  }
 }
 return '';
}
const totalLabel=/(?:[총종]\s*합\s*계|합\s*계\s*금\s*액|총\s*금\s*액|합\s*계|총\s*액|grand\s*total|total\s*amount)/i;
const tableHeader=/(?:품\s*목\s*명|품\s*명|상\s*품\s*명|수\s*량|단\s*가|금\s*액)/g;
function readQuantity(value:string){
 const v=clean(value).replace(/[:;]+$/,'').trim();
 const match=v.match(/(\d+(?:[,.]\d+)*)\s*(kg|ml|ea|pcs?|g|l|킬로그램|그램|리터|개|팩|박스|봉|병|통|세트)?$/i);
 if(!match)return {quantity:null,unit:'',quantityText:v.split(/\s{2,}/).at(-1)?.trim()??v,start:v.length};
 return {quantity:readNumber(match[1]),unit:normalizeInvoiceUnit(match[2]??''),quantityText:match[0],start:match.index??0};
}
function quantityBox(words:OCRWord[],quantityText:string){
 if(!quantityText)return;
 const target=normalizeName(quantityText);
 const matches=words.filter(w=>normalizeName(w.text)===target);
 if(matches.length===1)return matches[0].bbox;
 for(let i=0;i<words.length-1;i++){
  if(normalizeName(words[i].text+words[i+1].text)===target){
   const a=words[i].bbox,b=words[i+1].bbox;
   return {x0:Math.min(a.x0,b.x0),y0:Math.min(a.y0,b.y0),x1:Math.max(a.x1,b.x1),y1:Math.max(a.y1,b.y1)};
  }
 }
}
function parseItem(line:OCRLine):OCRLineCandidate|null{
 const text=line.text.normalize('NFKC').trim();
 if(!text||totalLabel.test(text)||/거래일자|문서번호|공급업체|공급받는|비고|검수용/.test(text))return null;
 const matches=[...text.matchAll(numberPattern)];
 // The rightmost amount cells are usually set apart and contain a numeric value.
 const amounts=matches.filter(m=>m[0].includes(',')||Number(m[0])>=100);
 if(amounts.length<2)return null;
 const [cost,amount]=amounts.slice(-2);
 const tail=text.slice((amount.index??0)+amount[0].length);
 if(/\d{2,}/.test(tail))return null;
 const prefix=text.slice(0,cost.index).trim().replace(/[|｜:;]+\s*$/,'').trim();
 // Strip a row number and any OCR border artifacts before it.
 const rowNumber=prefix.match(/^(?:[^\p{L}\p{N}]*|[^\p{L}\p{N}]*[a-z]\s*[|｜]\s*)(\d{1,3})(?:\s*[|｜.]\s*|\s+)/iu);
 let nameAndQuantity=rowNumber?prefix.slice(rowNumber[0].length):prefix;
 // PSM can put a stray border token before an otherwise clear numbered row.
 const internalNumber=nameAndQuantity.match(/^[^\p{Script=Hangul}]{0,12}[|｜]\s*\d{1,3}\s*[|｜]\s*/u);
 if(internalNumber)nameAndQuantity=nameAndQuantity.slice(internalNumber[0].length);
 const normalized=clean(nameAndQuantity).replace(/[:;]+$/,'').trim();
 const q=readQuantity(normalized);
 let name=normalized.slice(0,q.start).trim().replace(/[:;|._~^®]+/g,' ').replace(/\s{2,}/g,' ').trim();
 if(q.quantity===null){
  // When the quantity cell is unreadable retain its raw characters separately.
  const cells=normalized.split(/\s{2,}/).filter(Boolean);
  if(cells.length>1)name=cells.slice(0,-1).join(' ').trim();
 }
 name=name.replace(/^[^\p{L}]+|[^\p{L}\p{N})]+$/gu,'').trim();
 if(!/[\p{L}]/u.test(name)||name.length>100||name.length<1)return null;
 return {name,quantity:q.quantity,unit:q.unit,unitCost:readNumber(cost[0]),amount:readNumber(amount[0]),confidence:line.confidence,sourceLine:text.slice(0,2000),quantityText:q.quantityText.slice(0,100),quantityBox:quantityBox(line.words,q.quantityText)};
}
export function spatialLines(words:OCRWord[]):OCRLine[]{
 if(!words.length)return [];
 const sorted=[...words].filter(w=>w.text.trim()).sort((a,b)=>(a.bbox.y0+a.bbox.y1)-(b.bbox.y0+b.bbox.y1));
 const heights=sorted.map(w=>w.bbox.y1-w.bbox.y0).filter(h=>h>0).sort((a,b)=>a-b);
 const tolerance=Math.max(5,(heights[Math.floor(heights.length/2)]??20)*0.65);
 const groups:OCRWord[][]=[];
 for(const word of sorted){
  const last=groups.at(-1);
  const y=(word.bbox.y0+word.bbox.y1)/2;
  const groupY=last?last.reduce((s,w)=>s+(w.bbox.y0+w.bbox.y1)/2,0)/last.length:0;
  if(last&&Math.abs(y-groupY)<=tolerance)last.push(word);else groups.push([word]);
 }
 return groups.map(words=>{
  words.sort((a,b)=>a.bbox.x0-b.bbox.x0);
  const text=words.map((w,i)=>i&&w.bbox.x0-words[i-1].bbox.x1>tolerance*2?'   '+w.text:(i?' ':'')+w.text).join('');
  return {text,confidence:words.reduce((s,w)=>s+w.confidence,0)/words.length,words};
 });
}
export function extractInvoice(rawText:string,lines:OCRLine[]):ExtractionCandidate{
 const source=lines.length?lines:rawText.split(/\r?\n/).filter(x=>x.trim()).map(text=>({text,confidence:0,words:[]}));
 const allText=source.map(l=>l.text).join('\n');
 let totalAmount:number|null=null;
 for(const line of source){
  const label=line.text.match(totalLabel);
  if(label){const after=line.text.slice((label.index??0)+label[0].length),numbers=[...after.matchAll(numberPattern)];const total=numbers.at(-1);
   if(total)totalAmount=readNumber(total[0]);
  }
 }
 const header=source.findIndex(l=>(l.text.match(tableHeader)??[]).length>=2);
 const itemLines=source.slice(header<0?0:header+1);
 const items:OCRLineCandidate[]=[];
 let reachedTotal=false;
 for(const line of itemLines){
  if(totalLabel.test(line.text)){reachedTotal=true;continue;}
  if(reachedTotal)continue;
  const item=parseItem(line);
  if(item&&!items.some(i=>normalizeName(i.name)===normalizeName(item.name)&&i.quantityText===item.quantityText&&i.amount===item.amount))items.push(item);
 }
 // A separately recognized last amount with a currency marker, following item rows,
 // is useful evidence when the total label itself was missed by page segmentation.
 if(totalAmount===null&&items.length){
  const lastItemIndex=source.findLastIndex(l=>items.some(i=>i.sourceLine===l.text.trim().normalize('NFKC')));
  const possible=source.slice(lastItemIndex+1).filter(l=>/^\s*[|｜]?\s*[\d,]+\s*원\s*$/.test(l.text));
  if(possible.length===1)totalAmount=readNumber(possible[0].text.match(numberPattern)?.[0]??'');
 }
 return {...blankExtraction(),supplierName:supplierName(source),transactionDate:readDate(allText),documentNumber:documentNumber(allText),totalAmount,lines:items.slice(0,100)};
}
export function extractionScore(candidate:ExtractionCandidate){
 const count=[candidate.supplierName,candidate.transactionDate,candidate.documentNumber,candidate.totalAmount!==null].filter(Boolean).length;
 return count*12+candidate.lines.reduce((s,l)=>s+12+(l.quantity!==null?3:0)+(l.unit?3:0)+(lineComputedAmount(l)===l.amount&&l.quantity!==null&&l.unitCost!==null?5:0),0);
}
function itemScore(l:OCRLineCandidate){return (l.quantity!==null?3:0)+(l.unit?4:0)+(l.quantity!==null&&l.unitCost!==null&&lineComputedAmount(l)===l.amount?8:0)+(l.confidence??0)/100;}
export function mergeExtractions(primary:ExtractionCandidate,alternates:ExtractionCandidate[]):ExtractionCandidate{
 const merged={...primary,lines:primary.lines.map(l=>({...l}))};
 for(const a of alternates){
  if(!merged.supplierName)merged.supplierName=a.supplierName;
  if(!merged.transactionDate)merged.transactionDate=a.transactionDate;
  if(!merged.documentNumber)merged.documentNumber=a.documentNumber;
  if(merged.totalAmount===null)merged.totalAmount=a.totalAmount;
  for(const l of a.lines){
   const exact=merged.lines.findIndex(old=>normalizeName(old.name)===normalizeName(l.name)&&old.amount===l.amount&&old.unitCost===l.unitCost);
   if(exact>=0){if(itemScore(l)>itemScore(merged.lines[exact]))merged.lines[exact]={...l};continue;}
   // Alternative OCR passes often misread a product name. Do not create a
   // duplicate amount row when another pass already read that price and amount.
   if(!merged.lines.some(old=>old.amount===l.amount&&old.unitCost===l.unitCost)&&l.quantity!==null&&l.unitCost!==null&&lineComputedAmount(l)===l.amount)merged.lines.push({...l});
  }
 }
 return {...merged,lines:merged.lines.slice(0,100)};
}
