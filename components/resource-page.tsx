'use client';
import {useMemo,useState} from 'react';
import Image from 'next/image';
import {Download,Plus,RefreshCw,ChevronLeft,ChevronRight} from 'lucide-react';
import {resources,canWrite,isSelfRole,type Field} from '@/lib/resources';
import {dateKey,idOf,money,num,str,people,managers,type Row} from '@/lib/types';
import {download,get,pendingActions,retryPending,useSession} from '@/lib/client';
import {Badge,GridTable,Notice,Panel,Status} from './ui';
import {useAction,useQuery} from './hooks';
import {DetailDrawer,FormFields,OCRForm,PurchaseForm,Signature,type Lookups} from './forms';
type Payload={rows:Row[];lookups:Lookups};
type Modal={title:string;form?:Field[];initial?:Row;action?:string;extra?:Record<string,unknown>;row?:Row;kind?:'purchase'|'ocr'|'sign'|'detail'|'transfer'|'invoice-review';};
const f=(key:string,label:string,type?:Field['type'],extra:Partial<Field>={}):Field=>({key,label,type,required:true,...extra});
const n=(key:string,label:string,value=0)=>f(key,label,'number',{min:0,default:value});
const ref=(key:string,label:string,resource:string)=>f(key,label,'select',{ref:resource});
const isMoney=(key:string)=>['price','unit_cost','wage','sales','amount','base','allowance','deduction','net','rent','target'].includes(key);
const shortDate=(v:string)=>v.includes('T')?new Date(v).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',hour12:false}):v;
function PurchaseDetail({row,store,canReceive,onReceive}:{row:Row;store:string;canReceive:boolean;onReceive:(row:Row,mode:string)=>void}){
 const q=useQuery<Row[]>({view:'purchase_detail',store,id:idOf(row)});
 return <div className="stack">{q.error&&<Notice tone="error">{q.error}</Notice>}<GridTable rows={q.data??[]} search={false} cols={[{label:'품목',key:'name'},{label:'발주량',key:'quantity'},{label:'입고량',key:'received'},{label:'단위',key:'unit'},{label:'단가',key:'unit_cost',render:r=>money(r.unit_cost)},{label:'처리',render:r=>canReceive?<div className="button-row"><button className="button" disabled={num(r,'received')>=num(r,'quantity')||!['승인','부분 입고'].includes(str(row,'status'))} onClick={()=>onReceive(r,'입고')}>입고 검수</button><button className="button" disabled={!num(r,'received')} onClick={()=>onReceive(r,'반품')}>반품</button></div>:<span>조회</span>}]} /></div>;
}
function InvoiceReview({row,store,canReceive,busy,submit}:{row:Row;store:string;canReceive:boolean;busy:boolean;submit:(values:Record<string,unknown>)=>void}){
 const q=useQuery<Row[]>({view:'purchase_detail',store,id:str(row,'purchase_id')});
 const [content,setContent]=useState(str(row,'content')),[item,setItem]=useState(''),[quantity,setQuantity]=useState(0),[cost,setCost]=useState(0),[note,setNote]=useState('OCR 검수 승인'),[image,setImage]=useState(''),[error,setError]=useState('');
 async function viewImage(){try{const result=await get<{attachment:string}>({view:'invoice_attachment',store,id:idOf(row)});setImage(result.attachment);if(!result.attachment)setError('등록된 이미지가 없습니다.');}catch(e){setError(String(e));}}
 return <form className="stack" onSubmit={e=>{e.preventDefault();submit({id:row.id,content,...(item?{item_id:item,quantity,unit_cost:cost,note}:{})});}}>
 <button type="button" className="button" onClick={viewImage}>원본 이미지 확인</button>{error&&<Notice>{error}</Notice>}{image&&<Image src={image} alt="거래명세서 원본" className="invoice-image" width={800} height={600} unoptimized/>}
 <label className="control"><span>OCR 검수 내용</span><textarea rows={12} value={content} onChange={e=>setContent(e.target.value)} required/></label>
 {canReceive&&<><label className="control"><span>승인과 동시에 확정할 입고 품목 (선택)</span><select value={item} onChange={e=>{setItem(e.target.value);const r=q.data?.find(r=>r.id===e.target.value);setQuantity(r?num(r,'quantity')-num(r,'received'):0);setCost(num(r??{},'unit_cost'));}}><option value="">명세서만 승인</option>{(q.data??[]).filter(r=>num(r,'received')<num(r,'quantity')).map(r=><option key={r.id} value={idOf(r)}>{r.name} · 미입고 {num(r,'quantity')-num(r,'received')} {r.unit}</option>)}</select></label>{item&&<><label className="control"><span>검수 수량</span><input type="number" min=".001" step="any" value={quantity} onChange={e=>setQuantity(Number(e.target.value))}/></label><label className="control"><span>실제 단가</span><input type="number" min="0" value={cost} onChange={e=>setCost(Number(e.target.value))}/></label><label className="control"><span>검수 메모</span><textarea value={note} onChange={e=>setNote(e.target.value)}/></label></>}</>}
 <button className="button primary" disabled={busy||!content.trim()}>검수 승인{item?' 및 입고 확정':''}</button></form>;
}
function TransferForm({lookups,store,submit,busy}:{lookups:Lookups;store:string;submit:(body:Record<string,unknown>)=>void;busy:boolean}){
 const q=useQuery<Row[]>({view:'transfer_options',store});
 const [source,setSource]=useState(''),[destination,setDestination]=useState(''),[quantity,setQuantity]=useState(1);
 const ing=lookups.ingredients?.find(r=>r.id===source),choices=(q.data??[]).filter(r=>r.name===ing?.name&&r.unit===ing?.unit);
 return <form className="stack" onSubmit={e=>{e.preventDefault();const target=choices.find(r=>r.id===destination);if(target)submit({ingredient_id:source,destination_id:target.store_id,destination_ingredient_id:destination,quantity});}}>
 <label className="control"><span>출고 식자재</span><select required value={source} onChange={e=>{setSource(e.target.value);setDestination('');}}><option value="">선택</option>{(lookups.ingredients??[]).map(r=><option key={r.id} value={idOf(r)}>{r.name} ({r.unit})</option>)}</select></label><label className="control"><span>받는 매장 및 동일 품목</span><select required value={destination} onChange={e=>setDestination(e.target.value)}><option value="">선택</option>{choices.map(r=><option key={r.id} value={idOf(r)}>{r.store_name} · {r.name}</option>)}</select></label><label className="control"><span>이동 수량</span><input type="number" required min=".001" step="any" value={quantity} onChange={e=>setQuantity(Number(e.target.value))}/></label><button className="button primary" disabled={busy||!destination}>이동 승인 요청</button></form>;
}
function ShiftCalendar({rows,lookups,editable,onMove,onSelect}:{rows:Row[];lookups:Lookups;editable:boolean;onMove:(r:Row,date:string)=>void;onSelect:(r:Row)=>void}){
 const [offset,setOffset]=useState(0),[mode,setMode]=useState<'week'|'month'>('week');
 const dates=useMemo(()=>{const d=new Date();if(mode==='week'){d.setDate(d.getDate()-((d.getDay()+6)%7)+offset*7);}else{d.setMonth(d.getMonth()+offset,1);}const n=mode==='week'?7:new Date(d.getFullYear(),d.getMonth()+1,0).getDate();return Array.from({length:n},(_,i)=>{const v=new Date(d);v.setDate(v.getDate()+i);return dateKey(v);});},[offset,mode]);
 return <Panel title="근무 캘린더" action={<div className="button-row"><button className="button" onClick={()=>{setMode('week');setOffset(0);}}>주간</button><button className="button" onClick={()=>{setMode('month');setOffset(0);}}>월간</button><button className="icon-button" onClick={()=>setOffset(o=>o-1)}><ChevronLeft size={16}/></button><button className="icon-button" onClick={()=>setOffset(o=>o+1)}><ChevronRight size={16}/></button></div>}><div className="calendar">{dates.map(day=><div key={day} className="calendar-day" onDragOver={e=>{if(editable)e.preventDefault();}} onDrop={e=>{e.preventDefault();const r=rows.find(r=>r.id===e.dataTransfer.getData('text/plain'));if(r&&editable)onMove(r,day);}}><strong>{day.slice(5)}</strong>{rows.filter(r=>r.date===day).map(r=><button key={r.id} draggable={editable} onDragStart={e=>e.dataTransfer.setData('text/plain',idOf(r))} className="shift-chip" onClick={()=>onSelect(r)}>{lookups.employees?.find(e=>e.id===r.employee_id)?.name??'내 근무'}<small>{r.start}–{r.end}</small></button>)}</div>)}</div></Panel>;
}
export function ResourcePage({resource}:{resource:string}){
 const def=resources[resource],user=useSession(s=>s.user)!,store=useSession(s=>s.store),locations=useSession(s=>s.stores);
 const q=useQuery<Payload>({view:'resource',resource,store},resource==='leave_requests'||resource==='attendance_requests'||resource==='shifts'?4000:0),action=useAction(q.refresh);
 const [modal,setModal]=useState<Modal>(),[filter,setFilter]=useState(''),[error,setError]=useState(''),[dateFilter,setDateFilter]=useState(''),[retrying,setRetrying]=useState(false);
 const lookup=q.data?.lookups??{},rows=(q.data?.rows??[]).filter(r=>(!filter||String(r.status??r.category??r.kind??r.sold_out)===filter)&&(!dateFilter||String(r.date??r.month??r.created??r.start??'').startsWith(dateFilter)));
 const editable=canWrite(user.role_id,resource),manager=managers.includes(user.role_id),hr=people.includes(user.role_id),self=isSelfRole(user.role_id);
 const launch=(title:string,act:string,fields:Field[],extra:Record<string,unknown>={},initial:Row={})=>setModal({title,action:act,form:fields,extra,initial});
 const edit=(row?:Row)=>setModal({title:row?'정보 수정':def.label+' 등록',form:def.fields,initial:row,action:'save',extra:{resource,...(row?{id:row.id}:{})},row});
 const details=(row:Row)=>setModal({title:def.label+' 상세',kind:'detail',row});
 async function run(actionName:string,body:Record<string,unknown>,target?:string){const ok=await action.run(actionName,body,target);if(ok){setModal(undefined);if(resource==='stores'){const session=await get<{stores:Row[]}>({view:'session'});useSession.setState({stores:session.stores});}}}
 const exportFile=async(format:string,row?:Row)=>{try{await download({resource,format,store:row&&resource==='stores'?idOf(row):store,...(row?{id:idOf(row)}:{})});}catch(e){setError(String(e));}};
 const confirmDelete=(row:Row)=>{if(window.confirm('이 항목을 삭제하시겠습니까?'))void run('delete',{resource,id:row.id});};
 const name=(field:Field,r:Row)=>field.ref?(lookup[field.ref]?.find(i=>i.id===r[field.key])?.name??r[field.key]):r[field.key];
 const columnValue=(field:Field,r:Row)=>{
  if(resource==='employment_contracts'&&field.key==='end'){const expired=str(r,'end')<dateKey(),soon=Date.parse(str(r,'end'))-Date.parse(dateKey())<30*86400000;return <span>{r.end} {expired?<Badge tone="red">만료</Badge>:soon?<Badge tone="amber">만료 임박</Badge>:null}</span>;}
  if(field.key==='status')return <Status value={str(r,field.key)}/>;
  if(field.type==='boolean')return <Badge tone={num(r,field.key)?'amber':'neutral'}>{num(r,field.key)?'예':'아니오'}</Badge>;
  if(isMoney(field.key))return money(r[field.key]);
  if(field.key==='quantity'&&resource==='inventory')return <span className={num(r,'quantity')<num(r,'safety')?'error-text':''}>{num(r,'quantity').toLocaleString('ko-KR',{maximumFractionDigits:3})}{num(r,'quantity')<num(r,'safety')?' · 부족':''}</span>;
  if(resource==='inventory'&&field.key==='expires'&&str(r,'expires')&&str(r,'expires')<dateKey())return <span className="error-text">{r.expires} · 만료</span>;
  if(field.type==='textarea')return <span className="truncate-cell">{String(r[field.key]??'')}</span>;
  const val=name(field,r);return typeof val==='string'?shortDate(val):String(val??'—');
 };
 const approve=(kind:string,row:Row,yes:boolean)=>run(kind,{id:row.id,approve:yes});
 const actions=(row:Row)=><div className="button-row nowrap">
  <button className="button" onClick={()=>details(row)}>상세</button>
  {editable&&<button className="button" onClick={()=>edit(row)}>수정</button>}
  {editable&&def.allowDelete&&<button className="button danger" onClick={()=>confirmDelete(row)}>삭제</button>}
  {resource==='menu_items'&&manager&&<button className="button" disabled={action.busy} onClick={()=>run('save',{resource,id:row.id,values:{...row,sold_out:num(row,'sold_out')?0:1}})}>{num(row,'sold_out')?'품절 해제':'품절 처리'}</button>}
  {resource==='employees'&&['super','hr'].includes(user.role_id)&&<button className="button" onClick={()=>launch('소속 매장 이동','employee_transfer',[ref('destination_id','받는 매장','stores')],{id:row.id})}>인사 이동</button>}
  {resource==='inventory'&&manager&&<button className="button" onClick={()=>launch('재고 변동 등록','stock',[f('kind','유형','select',{options:['수동 입고','출고','폐기','재고 실사','재고 조정']}),n('quantity','수량'),f('unit','단위','select',{options:['kg','g','L','ml','EA'],default:str(lookup.ingredients?.find(i=>i.id===row.ingredient_id)??{},'unit')}),f('note','사유')],{ingredient_id:row.ingredient_id})}>재고 처리</button>}
  {resource==='purchase_orders'&&['super','operations'].includes(user.role_id)&&row.status==='승인 대기'&&<><button className="button primary" disabled={action.busy} onClick={()=>approve('purchase_approve',row,true)}>승인</button><button className="button" onClick={()=>approve('purchase_approve',row,false)}>반려</button></>}
  {resource==='stock_transfers'&&['super','operations'].includes(user.role_id)&&row.status==='승인 대기'&&<button className="button primary" disabled={action.busy} onClick={()=>run('transfer_approve',{id:row.id})}>이동 승인</button>}
  {resource==='invoices'&&row.status==='검수 대기'&&<button className="button primary" onClick={()=>setModal({title:'OCR 검수 및 승인',kind:'invoice-review',row})}>검수 승인</button>}
  {['leave_requests','attendance_requests'].includes(resource)&&hr&&row.status==='승인 대기'&&<><button className="button primary" disabled={action.busy} onClick={()=>approve(resource==='leave_requests'?'leave_decide':'attendance_decide',row,true)}>승인</button><button className="button" onClick={()=>approve(resource==='leave_requests'?'leave_decide':'attendance_decide',row,false)}>반려</button></>}
  {resource==='employment_contracts'&&((hr&&!row.employer_signature)||(user.employee_id===row.employee_id&&!row.signature))&&<button className="button primary" onClick={()=>setModal({title:'근로계약서 서명',kind:'sign',row})}>서명</button>}
  {resource==='payroll'&&hr&&row.status==='검수 대기'&&<button className="button" disabled={action.busy} onClick={()=>run('payroll_review',{id:row.id})}>검수</button>}
  {resource==='payroll'&&hr&&row.status==='검수 완료'&&<button className="button primary" disabled={action.busy} onClick={()=>run('payroll_finalize',{id:row.id})}>확정</button>}
  {['payroll','employment_contracts','daily_closings'].includes(resource)&&<button className="button" onClick={()=>exportFile('pdf',row)}>PDF</button>}
  {resource==='payments'&&['super','operations','manager','pos'].includes(user.role_id)&&!['결제 취소','환불'].includes(str(row,'status'))&&<button className="button" onClick={()=>launch('결제 취소 및 환불','refund',[f('kind','유형','select',{options:['환불','결제 취소']}),n('amount','금액',num(row,'amount')),f('note','사유')],{id:row.id})}>환불</button>}
 </div>;
 const filters=[...new Set((q.data?.rows??[]).map(r=>String(r.status??r.category??r.kind??r.sold_out??'')))].filter(Boolean);
 const employeeField=self?[]:[ref('employee_id','직원','employees')];
 const modalSubmit=(values:Record<string,unknown>)=>run(modal!.action!,{...modal!.extra,...values},resource==='stores'&&modal?.row?idOf(modal.row):store);
 return <div className="stack">
 {resource==='payroll'&&<Notice>급여 계산은 실제 출퇴근 시간에 기반한 시연용 산식입니다. 세금, 4대보험 및 법정수당은 운영용 검증 계산이 아닙니다.</Notice>}
 {resource==='employment_contracts'&&<Notice>계약서 및 전자서명은 시연용입니다.</Notice>}
 {(q.error||action.error||error)&&<Notice tone="error">{q.error||action.error||error}</Notice>}{resource==='purchase_orders'&&pendingActions(store,['receive']).length>0&&<Notice tone="error"><button className="button primary" disabled={retrying} onClick={async()=>{setRetrying(true);setError('');try{await retryPending('receive',store);setModal(undefined);await q.refresh();}catch(e){setError(String(e));}finally{setRetrying(false);}}}>미확인 입고 요청 재확인</button></Notice>}{action.message&&<Notice tone="success">{action.message}</Notice>}
 <div className="page-toolbar"><div className="button-row">{filters.length>1&&<select aria-label="상태 필터" value={filter} onChange={e=>setFilter(e.target.value)}><option value="">전체 상태 / 분류</option>{filters.map(v=><option key={v}>{v}</option>)}</select>}{['shifts','attendance','payroll','payments','purchase_orders','goods_receipts','daily_closings','inventory_movements'].includes(resource)&&<input aria-label="날짜 필터" type="month" value={dateFilter} onChange={e=>setDateFilter(e.target.value)}/>}<button className="button" onClick={q.refresh}><RefreshCw size={14}/>새로고침</button></div><div className="button-row"><button className="button" onClick={()=>exportFile('csv')}><Download size={14}/>CSV</button>
 {editable&&!(resource==='inventory'||resource==='payroll_rules'||resource==='stores'&&user.role_id==='manager')&&<button className="button primary" onClick={()=>edit()}><Plus size={16}/>등록</button>}
 {resource==='purchase_orders'&&manager&&<button className="button primary" onClick={()=>setModal({title:'발주서 작성',kind:'purchase'})}><Plus size={16}/>발주 작성</button>}
 {resource==='stock_transfers'&&manager&&<button className="button primary" onClick={()=>setModal({title:'매장 간 재고 이동',kind:'transfer'})}>이동 요청</button>}
 {resource==='invoices'&&manager&&<button className="button primary" onClick={()=>setModal({title:'거래명세서 등록',kind:'ocr'})}>OCR 등록</button>}
 {resource==='leave_requests'&&<button className="button primary" onClick={()=>launch('휴가 신청','leave',[...employeeField,f('start','시작일','date'),f('end','종료일','date'),f('reason','사유','textarea')])}>휴가 신청</button>}
 {resource==='attendance_requests'&&<button className="button primary" onClick={()=>launch('근태 수정 요청','attendance_request',[...employeeField,f('date','근무일','date'),f('clock_in','출근','time'),f('clock_out','퇴근','time'),f('reason','사유','textarea')])}>수정 요청</button>}
 {resource==='attendance'&&<><button className="button primary" onClick={()=>self?run('clock',{type:'in'}):launch('출근 처리','clock',employeeField,{type:'in'})}>출근</button><button className="button" onClick={()=>launch('퇴근 처리','clock',[...employeeField,n('break_minutes','휴게 시간 (분)',30)],{type:'out'})}>퇴근</button></>}
 {resource==='payroll'&&hr&&<button className="button primary" onClick={()=>launch('근태 기반 급여 계산','payroll_calculate',[f('month','정산월','month'),n('allowance','추가 수당'),n('deduction','추가 공제')])}>급여 계산</button>}
 </div></div>
 {resource==='shifts'&&<ShiftCalendar rows={q.data?.rows??[]} lookups={lookup} editable={editable} onMove={(row,date)=>run('save',{resource,id:row.id,values:{...row,date}})} onSelect={row=>editable?edit(row):details(row)}/>}
 {resource==='leave_requests'&&self&&<div className="notice">잔여 휴가 {lookup.employees?.[0]?.leave_balance??0}일</div>}
 {resource==='attendance'&&<div className="notice">조회 목록의 실제 근무시간 합계 {rows.reduce((sum,r)=>sum+num(r,'hours'),0).toFixed(1)}시간</div>}
 <Panel title={def.label} detail={locations.find(s=>s.id===store)?.name?.toString()??'전 매장'}>{q.loading?<div className="empty">데이터를 불러오는 중…</div>:<GridTable<Row> rows={rows.map(r=>({...r,_search:def.fields.map(f=>String(name(f,r)??'')).join(' ')}))} pageSize={12} cols={[...def.fields.filter(f=>!['document','content','x','y','width','height','rotation'].includes(f.key)).map(field=>({label:field.label,key:field.key,render:(r:Row)=>columnValue(field,r),num:field.type==='number'})),...(resource==='menu_items'?[{label:'레시피 원가',render:(r:Row)=>money(r.cost),num:true}]:[]),...(resource==='attendance'?[{label:'근무시간',key:'hours',render:(r:Row)=>num(r,'hours').toFixed(2)+'시간',num:true}]:[]),{label:'관리',render:actions}]}/>}</Panel>
 {modal&&<DetailDrawer title={modal.title} close={()=>setModal(undefined)}>
 {action.error&&<Notice tone="error">{action.error}</Notice>}
 {modal.kind==='purchase'?<PurchaseForm lookups={lookup} inventory={lookup.inventory??[]} submit={values=>run('purchase',values)} busy={action.busy}/>:modal.kind==='transfer'?<TransferForm lookups={lookup} store={store} submit={values=>run('transfer',values)} busy={action.busy}/>:modal.kind==='invoice-review'&&modal.row?<InvoiceReview row={modal.row} store={store} canReceive={manager} busy={action.busy} submit={values=>run('invoice_approve',values)}/>:modal.kind==='ocr'?<OCRForm lookups={lookup} submit={values=>run('invoice',values)} busy={action.busy}/>:modal.kind==='sign'?<><pre className="document-preview">{modal.row?.document}</pre><Signature busy={action.busy} submit={strokes=>run('sign',{id:modal.row?.id,side:hr&&!modal.row?.employer_signature?'employer':'worker',strokes})}/></>:modal.kind==='detail'&&modal.row?<div className="stack"><dl className="detail-list">{def.fields.map(field=><div key={field.key}><dt>{field.label}</dt><dd>{field.type==='textarea'?String(modal.row![field.key]??''):columnValue(field,modal.row!)}</dd></div>)}{modal.row.status&&<div><dt>상태</dt><dd><Status value={str(modal.row,'status')}/></dd></div>}</dl>
 {resource==='purchase_orders'&&<PurchaseDetail row={modal.row} store={store} canReceive={manager} onReceive={(r,mode)=>launch(mode+' 검수','receive',[n('quantity','검수 수량',mode==='반품'?num(r,'received'):num(r,'quantity')-num(r,'received')),n('unit_cost','실제 단가',num(r,'unit_cost')),f('note','차이 및 반품 사유','textarea',{required:false})],{id:r.id,mode})}/>}
 {resource==='employment_contracts'&&<div className="notice">사용자 서명 {modal.row.employer_signature?'완료':'대기'} · 직원 서명 {modal.row.signature?'완료':'대기'}</div>}{actions(modal.row)}</div>:<FormFields key={modal.title+String(modal.row?.id??'')} fields={modal.form??[]} initial={modal.initial} lookups={lookup} submit={modalSubmit} busy={action.busy}/>}
 </DetailDrawer>}
 </div>;
}
