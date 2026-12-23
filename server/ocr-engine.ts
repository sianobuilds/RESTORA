import {createHash} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import {createWorker,OEM,PSM,type Page,type Worker} from 'tesseract.js';
import {lineComputedAmount,normalizeInvoiceUnit,ocrWarnings,type InvoiceOCRResult,type OCRPass} from '@/lib/invoice-ocr';
import {extractInvoice,extractionScore,mergeExtractions,spatialLines,type ExtractionCandidate,type OCRLine} from './ocr-extraction';
import {fail} from './auth';

const maxBytes=5_000_000;
const maxPixels=30_000_000;
export function imageBytes(attachment:string):Buffer{
 const match=attachment.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/);
 if(!match)fail('PNG, JPEG 또는 WebP 원본 이미지를 등록하세요.');
 const bytes=Buffer.from(match[2],'base64');
 if(!bytes.length||bytes.length>maxBytes)fail('5MB 이하의 거래명세서 이미지를 등록하세요.');
 return bytes;
}
export const imageDigest=(attachment:string)=>createHash('sha256').update(imageBytes(attachment)).digest('hex');
async function preprocess(bytes:Buffer,rotation:number){
 const original=sharp(bytes,{limitInputPixels:maxPixels,failOn:'error'});
 const metadata=await original.metadata();
 if(!metadata.format||!['png','jpeg','webp'].includes(metadata.format)||!metadata.width||!metadata.height)fail('읽을 수 없는 거래명세서 이미지 형식입니다.');
 const oriented=await original.autoOrient().flatten({background:'#ffffff'}).rotate(rotation,{background:'#ffffff'}).toBuffer();
 // Upscaling is capped to avoid excessive memory use on very large scans.
 const {data:gray,info:{width,height}}=await sharp(oriented).resize({width:2600,height:2600,fit:'inside'}).grayscale().median(3).raw().toBuffer({resolveWithObject:true});
 const raw={width,height,channels:1 as const};
 const contrast=await sharp(gray,{raw}).normalise().sharpen().png().toBuffer();
 // Estimate the local illumination and flatten shadows, folds and uneven paper.
 const background=await sharp(gray,{raw}).blur(18).grayscale().raw().toBuffer();
 const flattened=Buffer.alloc(gray.length),binary=Buffer.alloc(gray.length);
 const histogram=new Array<number>(256).fill(0);
 for(const value of background)histogram[value]++;
 let seen=0,median=128;
 for(let i=0;i<256;i++){seen+=histogram[i];if(seen>=background.length/2){median=i;break;}}
 const darkBackground=Math.max(55,Math.round(median*0.66));
 for(let i=0;i<gray.length;i++){
  const diff=background[i]-gray[i];
  // Suppress dark surfaces outside the illuminated document. Keep text darker
  // than its immediate neighborhood even on faded or stained paper.
  const dark=background[i]<darkBackground;
  flattened[i]=dark?255:Math.max(0,Math.min(255,255-diff*3));
  binary[i]=!dark&&diff>23&&gray[i]<230?0:255;
 }
 return {contrast,flattened:await sharp(flattened,{raw}).png().toBuffer(),binary:await sharp(binary,{raw}).median(3).png().toBuffer()};
}
type Pass={method:string;data:Page;candidate:ExtractionCandidate;image:Buffer};
function analyze(data:Page){
 const lines:OCRLine[]=(data.blocks??[]).flatMap(block=>block.paragraphs.flatMap(p=>p.lines.map(l=>({text:l.text,confidence:l.confidence,words:l.words.map(w=>({text:w.text,confidence:w.confidence,bbox:w.bbox}))}))));
 const candidates=[extractInvoice(data.text,lines),extractInvoice(data.text,spatialLines(lines.flatMap(l=>l.words))),extractInvoice(data.text,[])];
 return candidates.sort((a,b)=>extractionScore(b)-extractionScore(a))[0];
}
function summarize(pass:Pass):OCRPass{return {method:pass.method,confidence:pass.data.confidence,characters:pass.data.text.trim().length,rawText:pass.data.text.slice(0,100000)};}
function strength(pass:Pass){return extractionScore(pass.candidate)+Math.min(pass.data.confidence,100)/10+(pass.data.text.trim().length>20?1:0);}
function complete(candidate:ExtractionCandidate){
 return Boolean(candidate.supplierName&&candidate.documentNumber&&candidate.transactionDate&&candidate.totalAmount!==null&&candidate.lines.length&&candidate.lines.every(l=>l.quantity!==null&&l.unit&&l.unitCost!==null&&lineComputedAmount(l)===l.amount)&&candidate.lines.reduce((sum,l)=>sum+(l.amount??0),0)===candidate.totalAmount);
}
async function improveQuantities(worker:Worker,passes:Pass[],merged:ExtractionCandidate):Promise<OCRPass[]>{
 const results:OCRPass[]=[];
 const targets=merged.lines.filter(l=>!l.unit||l.quantity===null||lineComputedAmount(l)!==l.amount).slice(0,12);
 if(!targets.length)return results;
 await worker.reinitialize('eng',OEM.LSTM_ONLY);
 await worker.setParameters({tessedit_pageseg_mode:PSM.SINGLE_LINE,tessedit_char_whitelist:'0123456789.,kgKGLlmlMLEAeaPCS pcs',user_defined_dpi:'300'});
 for(const target of targets){
  const sources=passes.flatMap(pass=>pass.candidate.lines.filter(l=>l.amount===target.amount&&l.unitCost===target.unitCost&&l.quantityBox&&Math.abs(pass.data.rotateRadians??0)<0.01).map(l=>({pass,line:l}))).sort((a,b)=>(b.line.confidence??0)-(a.line.confidence??0));
  for(const {pass,line} of sources.slice(0,2)){
   const box=line.quantityBox!;
   const meta=await sharp(pass.image).metadata(),padding=Math.max(8,Math.round((box.y1-box.y0)*0.4));
   const left=Math.max(0,box.x0-padding),top=Math.max(0,box.y0-padding);
   const width=Math.min((meta.width??0)-left,box.x1-box.x0+padding*2),height=Math.min((meta.height??0)-top,box.y1-box.y0+padding*2);
   if(width<8||height<8)continue;
   const crop=await sharp(pass.image).extract({left,top,width,height}).resize({height:Math.max(90,height),fit:'inside'}).extend({top:12,bottom:12,left:12,right:12,background:'#ffffff'}).png().toBuffer();
   const {data}=await worker.recognize(crop,{}, {text:true});
   const raw=data.text.trim().normalize('NFKC'),match=raw.match(/^(\d+(?:[,.]\d+)*)\s*(kg|ml|ea|pcs?|g|l)$/i);
   results.push({method:'수량·단위 확대 인식 ('+target.name+')',confidence:data.confidence,characters:raw.length,rawText:data.text});
   if(!match)continue;
   const quantity=Number(match[1].replace(/,/g,'')),unit=normalizeInvoiceUnit(match[2]);
   if(quantity>0&&target.unitCost!==null&&target.amount!==null&&Math.round(quantity*target.unitCost)===target.amount){
    target.quantity=quantity;target.unit=unit;target.quantityText=raw;target.confidence=Math.min(target.confidence??100,data.confidence);
    break;
   }
  }
 }
 return results;
}

/** Local, real OCR. The original bytes are kept separately and are never mutated. */
export async function recognizeInvoice(attachment:string,rotation=0):Promise<InvoiceOCRResult>{
 const bytes=imageBytes(attachment);
 if(![0,90,180,270].includes(rotation))fail('회전 각도를 확인하세요.');
 const images=await preprocess(bytes,rotation);
 const langPath=path.join(process.cwd(),'public','runtime');
 for(const lang of ['kor','eng']){
  try{const file=await fs.stat(path.join(langPath,lang+'.traineddata.gz'));if(file.size<100000)throw new Error('invalid');}
  catch{fail('한국어·영어 OCR 학습 데이터가 없습니다. npm run assets를 실행한 뒤 다시 시도하세요.',503);}
 }
 let worker:Worker|undefined;
 try{
  worker=await createWorker(['kor','eng'],OEM.LSTM_ONLY,{langPath,cacheMethod:'none',gzip:true});
  await worker.setParameters({preserve_interword_spaces:'1',user_defined_dpi:'300'});
  const passes:Pass[]=[];
  const strategies=[
   {method:'명암 보정 · 자동 문서 분할',image:images.contrast,psm:PSM.AUTO},
   {method:'국소 대비 및 그림자 보정 · 자동 분할',image:images.flattened,psm:PSM.AUTO},
   {method:'노이즈 제거 및 적응 이진화 · 표 행 분할',image:images.binary,psm:PSM.SINGLE_BLOCK},
   {method:'명암 보정 · 표 행 분할',image:images.contrast,psm:PSM.SINGLE_BLOCK},
  ];
  for(const strategy of strategies){
   await worker.setParameters({tessedit_pageseg_mode:strategy.psm});
   const {data}=await worker.recognize(strategy.image,{rotateAuto:true},{text:true,blocks:true});
   passes.push({method:strategy.method,data,candidate:analyze(data),image:strategy.image});
   if(complete(passes.at(-1)!.candidate)&&data.confidence>=85)break;
  }
  const ranked=[...passes].sort((a,b)=>strength(b)-strength(a));
  const best=ranked[0];
  const merged=mergeExtractions(best.candidate,ranked.slice(1).map(p=>p.candidate));
  const quantityPasses=await improveQuantities(worker,ranked,merged);
  const extraction={...merged,lines:merged.lines.map(({quantityBox,...line})=>{void quantityBox;return line;})};
  const result:InvoiceOCRResult={rawText:best.data.text.slice(0,100000),confidence:best.data.text.trim()?best.data.confidence:null,method:best.method,rotation,deskew:Number(((best.data.rotateRadians??0)*180/Math.PI).toFixed(2)),extraction,passes:[...passes.map(summarize),...quantityPasses],warnings:[]};
  result.warnings=ocrWarnings(result);
  if(passes.length>1)result.warnings.push('여러 실제 OCR 인식 결과를 비교해 추출했습니다. 원문 및 대체 인식 결과를 원본과 대조하세요.');
  return result;
 }catch(error){
  console.error('RESTORA invoice OCR failed',error instanceof Error?error.message:String(error));
  return fail('OCR 엔진 초기화 또는 인식에 실패했습니다. 이미지와 한국어·영어 학습 데이터 상태를 확인하고 다시 시도하세요.',502);
 }finally{await worker?.terminate();}
}
