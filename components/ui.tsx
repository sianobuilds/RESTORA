'use client';
import {createPaginatedRowModel,rowPaginationFeature,tableFeatures,useTable} from '@tanstack/react-table';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {ArrowDown,ArrowLeft,ArrowRight,ArrowUp,ChevronLeft,ChevronRight,Database,Info,Search,X} from 'lucide-react';
export function Badge({children,tone='neutral'}:{children:ReactNode;tone?:'neutral'|'green'|'amber'|'red'|'blue'}){return <span className={'badge '+tone}>{children}</span>;}
export function statusTone(s:string){return /긴급|실패|미납|연체|취소|차단/.test(s)?'red':/완료|완납|승인|확정|정상|입주$/.test(s)?'green':/대기|검토|부분납|요청|높음/.test(s)?'amber':'blue';}
export function Status({value}:{value:string}){return <Badge tone={statusTone(value)}>{value}</Badge>;}
export function Panel({title,detail,action,children,className=''}:{title?:string;detail?:string;action?:ReactNode;children:ReactNode;className?:string}){
  return <section className={'panel '+className}>{title&&<header className="panel-head"><div><h2>{title}</h2>{detail&&<p>{detail}</p>}</div>{action}</header>}{children}</section>;
}
export function Notice({children,tone='info'}:{children:ReactNode;tone?:'info'|'success'|'error'}){return <div className={'notice '+tone} role={tone==='error'?'alert':'status'}><Info size={16}/><div>{children}</div></div>;}
export function Empty({text='표시할 데이터가 없습니다.'}:{text?:string}){return <div className="empty"><Database size={22}/><p>{text}</p></div>;}
export function FieldControl({label,children}:{label:string;children:ReactNode}){return <label className="control"><span>{label}</span>{children}</label>;}
const tablePagination=tableFeatures({rowPaginationFeature,paginatedRowModel:createPaginatedRowModel()});
type Column<T>={label:string;key?:keyof T;render?:(row:T)=>ReactNode;num?:boolean};
export function GridTable<T>({rows,cols,search=true,pageSize=9,onSelect}:{rows:T[];cols:Column<T>[];search?:boolean;pageSize?:number;onSelect?:(row:T)=>void}){
 const [query,setQuery]=useState(''),[page,setPage]=useState(0),[sort,setSort]=useState<{key:keyof T;dir:number}>();
 const filtered=rows.filter(r=>!query||Object.values(r as object).join(' ').toLowerCase().includes(query.toLowerCase()));
 if(sort)filtered.sort((a,b)=>(typeof a[sort.key]==='number'&&typeof b[sort.key]==='number'?(a[sort.key] as number)-(b[sort.key] as number):String(a[sort.key]??'').localeCompare(String(b[sort.key]??''),'ko'))*sort.dir);
 const max=Math.max(1,Math.ceil(filtered.length/pageSize)),current=Math.min(page,max-1);
 const ordered=filtered.map(value=>({value}));
 const table=useTable({features:tablePagination,data:ordered,columns:[],state:{pagination:{pageIndex:current,pageSize}},autoResetPageIndex:false});
 return <>
  {search&&<div className="table-toolbar"><label className="inline-search"><Search size={16}/><input aria-label="목록 검색" placeholder="목록 검색" value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}}/></label><span>총 {filtered.length.toLocaleString('ko-KR')}건</span></div>}
  {!filtered.length?<Empty/>:<div className="table-scroll"><table><thead><tr>{cols.map(c=><th key={c.label} className={c.num?'numeric':''}>{c.key?<button className="th-button" onClick={()=>setSort({key:c.key!,dir:sort?.key===c.key?-sort!.dir:1})}>{c.label}{sort?.key===c.key?(sort?.dir===1?<ArrowUp size={12}/>:<ArrowDown size={12}/>):null}</button>:c.label}</th>)}{onSelect&&<th>상세</th>}</tr></thead><tbody>{table.getRowModel().rows.map(({original:{value:r},id})=><tr key={id}>{cols.map(c=><td key={c.label} className={c.num?'numeric':''}>{c.render?c.render(r):c.key?String(r[c.key]??'—'):'—'}</td>)}{onSelect&&<td><button className="icon-button" aria-label="상세 열기" onClick={()=>onSelect(r)}><ArrowRight size={15}/></button></td>}</tr>)}</tbody></table></div>}
  {max>1&&<footer className="pagination"><span>{current*pageSize+1}–{Math.min((current+1)*pageSize,filtered.length)} / {filtered.length}</span><button className="icon-button" aria-label="이전 페이지" disabled={!current} onClick={()=>setPage(current-1)}><ChevronLeft size={16}/></button><span>{current+1} / {max}</span><button className="icon-button" aria-label="다음 페이지" disabled={current===max-1} onClick={()=>setPage(current+1)}><ChevronRight size={16}/></button></footer>}
 </>;
}
export function Drawer({title,close,children}:{title:string;close:()=>void;children:ReactNode}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{ref.current?.showModal();},[]);
 return <dialog ref={ref} className="drawer" onCancel={close}><header><h2>{title}</h2><button className="icon-button" aria-label="닫기" onClick={close}><X size={19}/></button></header><div className="drawer-body">{children}</div></dialog>;
}
export function Flow({items}:{items:string[]}){return <div className="flow">{items.map((item,i)=><div key={item}>{i>0&&<ArrowRight size={16}/>}<span>{item}</span></div>)}</div>;}
export function BackButton({onClick}:{onClick:()=>void}){return <button className="button" onClick={onClick}><ArrowLeft size={15}/>돌아가기</button>;}
