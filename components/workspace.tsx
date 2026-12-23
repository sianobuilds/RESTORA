'use client';
import {useEffect,useState} from 'react';
import {useRouter} from 'next/navigation';
import Link from './link';
import {ArrowRight,BarChart3,Building2,CalendarDays,ChefHat,ChevronDown,ClipboardList,CreditCard,FileText,LayoutDashboard,LogOut,Menu,Package,Settings,ShoppingCart,Store,Users,Utensils,Wallet,X,Clock3,UserCircle,CheckCircle2} from 'lucide-react';
import {act,get,useSession} from '@/lib/client';
import {resources,canRead,isSelfRole} from '@/lib/resources';
import {dateKey,roleNames,headquarters,managers,idOf,num,str,type Role,type Row,type User} from '@/lib/types';
import {Dashboard,Metric} from './dashboard';
import {ResourcePage} from './resource-page';
import {KDS,POS} from './pos';
import {Notice,Panel,GridTable,Badge} from './ui';
import {useAction,useQuery} from './hooks';
type Account=User&{store_name?:string};
const roleOrder:Role[]=['super','operations','hr','manager','pos','kitchen','employee'];
const home=(role:Role)=>role==='pos'?'pos':role==='kitchen'?'kds':role==='employee'?'my-home':'dashboard';
const brand=<><span className="brand-mark"><Utensils size={20}/></span><span className="brand-word">RESTORA</span></>;
function Login(){
 const q=useQuery<Account[]>({view:'accounts'}),setSession=useSession(s=>s.setSession),router=useRouter(),[role,setRole]=useState<Role>('super'),[account,setAccount]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const choices=(q.data??[]).filter(a=>a.role_id===role),current=choices.find(a=>a.id===account)??choices[0];
 async function login(){if(!current)return;setBusy(true);setError('');try{const result=await act<{token:string;user:User}>('login',{id:current.id},'');const session=await get<{stores:Row[]}>({view:'session'},result.token);setSession(result.token,result.user,session.stores);router.replace('/'+home(role));}catch(e){setError(String(e));}finally{setBusy(false);}}
 return <main className="login-page"><section className="login-intro"><div className="login-brand">{brand}</div><div><div className="login-eyebrow"><span className="live-dot"/>외식업 통합 운영 시스템</div><h1>매장의 모든 운영을<br/>한곳에서 관리하세요.</h1><p>판매, 주방, 식자재, 인사와 경영 데이터를 연결하는 다점포 ERP</p><div className="login-stats"><div><strong>6</strong><span>가상 운영 매장</span></div><div><strong>7</strong><span>업무 역할</span></div><div><strong>90일</strong><span>판매 데이터</span></div></div></div><small>RESTORA · 가상 데이터 기반 데모 환경</small></section>
 <section className="login-content"><div className="login-box"><div className="login-small-brand">{brand}</div><h2>데모 계정 로그인</h2><p>체험할 업무 역할과 매장을 선택하세요.</p><div className="role-list">{roleOrder.map(r=><button key={r} onClick={()=>{setRole(r);setAccount('');}} className={'role-option '+(role===r?'selected':'')}><span className="role-radio"/><span>{roleNames[r]}</span>{role===r&&<CheckCircle2 size={17}/>}</button>)}</div>
 {current?.store_id&&<label className="control"><span>배정 매장</span><select value={current.id} onChange={e=>setAccount(e.target.value)}>{choices.map(a=><option key={a.id} value={a.id}>{a.store_name} · {a.name}</option>)}</select></label>}
 {(error||q.error)&&<Notice tone="error">{error||q.error}</Notice>}<button className="button primary login-submit" disabled={busy||!current} onClick={login}>{busy?'로그인 중…':'데모 시작'}<ArrowRight size={18}/></button><div className="login-foot">모든 정보는 시연을 위해 생성한 가상 데이터입니다.</div></div></section></main>;
}
const groupIcon:Record<string,typeof Store>={'매장 운영':Store,'재고 · 구매':Package,'인사 · 근태':Users,'급여 · 회계':Wallet,'설정':Settings,'내 업무':UserCircle};
function SelfHome(){
 const store=useSession(s=>s.store),user=useSession(s=>s.user)!;
 const schedule=useQuery<{rows:Row[]}>({view:'resource',resource:'shifts',store},4000),attendance=useQuery<{rows:Row[]}>({view:'resource',resource:'attendance',store},4000),notices=useQuery<{rows:Row[]}>({view:'resource',resource:'notices',store},4000),leave=useQuery<{rows:Row[];lookups:Record<string,Row[]>}>({view:'resource',resource:'leave_requests',store},4000);
 const a=useAction(attendance.refresh),today=dateKey(),shift=schedule.data?.rows.filter(r=>r.date===today)??[],att=attendance.data?.rows.find(r=>r.date===today),[breakMinutes,setBreakMinutes]=useState(30);
 return <div className="stack"><div className="employee-welcome"><div><h2>{user.name}님, 안녕하세요.</h2><p>{today} · 오늘의 업무를 확인하세요.</p></div><Badge tone="blue">{roleNames[user.role_id]}</Badge></div>{a.error&&<Notice tone="error">{a.error}</Notice>}{a.message&&<Notice tone="success">{a.message}</Notice>}<div className="metrics"><Metric label="오늘 근무" value={shift.length?str(shift[0],'start')+' ~ '+str(shift[0],'end'):'근무 일정 없음'} detail={shift[0]?.team?.toString()} icon={CalendarDays}/><Metric label="출근 상태" value={att?att.clock_out?'퇴근 완료':'근무 중':'출근 전'} detail={att?'출근 '+att.clock_in:''} icon={Clock3}/><Metric label="잔여 휴가" value={num(leave.data?.lookups.employees?.[0]??{},'leave_balance')+'일'} icon={Users}/></div><Panel title="출퇴근 기록"><div className="panel-body stack"><div className="button-row"><button className="button primary touch-button" disabled={Boolean(att)||a.busy} onClick={()=>a.run('clock',{type:'in'})}>출근하기</button><label className="control"><span>휴게시간 (분)</span><input type="number" min="0" value={breakMinutes} onChange={e=>setBreakMinutes(Number(e.target.value))}/></label><button className="button touch-button" disabled={!att||!!att.clock_out||a.busy} onClick={()=>a.run('clock',{type:'out',break_minutes:breakMinutes})}>퇴근하기</button></div></div></Panel><div className="quick-grid">{[['shifts','근무표',CalendarDays],['leave_requests','휴가 신청',CalendarDays],['attendance_requests','근태 수정 요청',Clock3],['employment_contracts','근로계약서',FileText],['payroll','급여명세서',Wallet],['notices','공지사항',ClipboardList]].map(([key,label,Icon])=>{const C=Icon as typeof Store;return <Link className="quick-link" href={'/'+key} key={String(key)}><C size={22}/><strong>{String(label)}</strong><ArrowRight size={16}/></Link>;})}</div><Panel title="이번 달 근무 일정"><GridTable rows={(schedule.data?.rows??[]).filter(r=>str(r,'date').startsWith(today.slice(0,7))).sort((a,b)=>str(a,'date').localeCompare(str(b,'date')))} cols={[{label:'일자',key:'date'},{label:'시작',key:'start'},{label:'종료',key:'end'},{label:'근무조',key:'team'}]} search={false}/></Panel><Panel title="매장 공지"><div className="panel-body stack">{(notices.data?.rows??[]).map(n=><div key={n.id}><strong>{n.title}</strong><p>{n.content}</p></div>)}</div></Panel></div>;
}
export function Workspace({page}:{page:string}){
 const {user,store,stores,setSession,setStore,clear}=useSession(),router=useRouter(),[ready,setReady]=useState(false),[mobile,setMobile]=useState(false),[collapsed,setCollapsed]=useState<string[]>([]);
 useEffect(()=>{let active=true;const restore=async()=>{const saved=sessionStorage.getItem('restora-token');if(saved&&!useSession.getState().user){try{const s=await get<{user:User;stores:Row[]}>({view:'session'},saved);if(active)setSession(saved,s.user,s.stores);}catch{if(active)clear();}}if(active)setReady(true);};void restore();return()=>{active=false;};},[setSession,clear]);
 useEffect(()=>{if(ready&&user&&page==='home')router.replace('/'+home(user.role_id));},[ready,user,page,router]);
 if(!ready)return <div className="route-message">RESTORA를 불러오는 중…</div>;
 if(!user)return <Login/>;
 const role=user.role_id,self=isSelfRole(role),isManager=managers.includes(role),dashboardAccess=['super','operations','hr','manager'].includes(role),posAccess=isManager||role==='pos',kdsAccess=isManager||role==='kitchen';
 const current=page==='home'?home(role):page;
 const groups:Record<string,{key:string;label:string;icon:typeof Store}[]>={};
 const add=(g:string,key:string,label:string,icon:typeof Store)=>{(groups[g]??=[]).push({key,label,icon});};
 if(dashboardAccess){add('운영 현황','dashboard',headquarters(role)?'통합 대시보드':'매장 대시보드',LayoutDashboard);add('운영 현황','analytics','경영 분석',BarChart3);}
 if(self)add('내 업무','my-home','내 대시보드',LayoutDashboard);
 if(posAccess)add('매장 운영','pos','POS 주문·결제',ShoppingCart);
 if(kdsAccess)add('매장 운영','kds','KDS 주방 화면',ChefHat);
 if(isManager)add('매장 운영','layout','테이블 배치 편집',Building2);
 for(const [key,def] of Object.entries(resources)){
  if(!canRead(role,key))continue;
  if(self){
   if(def.own||key==='notices')add('내 업무',key,def.label,groupIcon[def.group]??FileText);
   else if(role==='pos'&&['payments','refunds'].includes(key))add('매장 운영',key,def.label,CreditCard);
  }else add(def.group,key,def.label,groupIcon[def.group]??FileText);
 }
 const accessible=Object.values(groups).flat().some(r=>r.key===current);
 const label=Object.values(groups).flat().find(r=>r.key===current)?.label??'페이지';
 const location=stores.find(s=>s.id===store);
 const logout=async()=>{try{await act('logout');}finally{clear();router.replace('/');}};
 return <div className="shell">{mobile&&<div className="restora-overlay" onClick={()=>setMobile(false)}/>}<aside className={'sidebar restora-sidebar '+(mobile?'mobile-open':'')}><div className="restora-logo"><Link href={'/'+home(role)} onClick={()=>setMobile(false)}>{brand}</Link><button className="mobile-close icon-button" onClick={()=>setMobile(false)}><X size={20}/></button></div><div className="side-context"><div className="store-icon"><Store size={19}/></div><div><strong>{headquarters(role)?'RESTORA 본사':location?.name}</strong><small>{roleNames[role]}</small></div></div><nav>{Object.entries(groups).map(([group,items])=><div className="nav-group" key={group}><button className="nav-label nav-heading" onClick={()=>setCollapsed(c=>c.includes(group)?c.filter(x=>x!==group):[...c,group])}>{group}<ChevronDown size={13} className={collapsed.includes(group)?'rotate-closed':''}/></button>{!collapsed.includes(group)&&items.map(({key,label,icon:Icon})=><Link key={key} href={'/'+key} className={current===key?'active':''} onClick={()=>setMobile(false)}><Icon size={16}/><span>{label}</span></Link>)}</div>)}</nav><div className="side-foot"><span/>서버 데이터 연결됨</div></aside>
 <div className="shell-main"><header className="topbar"><div className="crumb"><button className="button mobile-trigger" onClick={()=>setMobile(true)}><Menu size={19}/></button><span>RESTORA</span><span>/</span><strong>{label}</strong></div><div className="header-tools">{headquarters(role)&&<label className="header-select"><Store size={15}/><select aria-label="작업 매장" value={store} onChange={e=>setStore(e.target.value)}>{stores.map(s=><option key={s.id} value={idOf(s)}>{s.name}</option>)}</select><ChevronDown size={12}/></label>}<span className="header-date">{dateKey()}</span><div className="user-info"><span className="avatar">{user.name.slice(0,1)}</span><span><strong>{user.name}</strong><small>{roleNames[role]}</small></span></div><button className="icon-button" onClick={logout} aria-label="로그아웃" title="로그아웃"><LogOut size={17}/></button></div></header>
 <main className="work-area"><div className="work-title"><div><div className="workspace-label">{location?.name??'RESTORA'} <span>·</span> {roleNames[role]}</div><h1>{label}</h1><p>{current==='dashboard'?'매출, 재고 및 인력 운영 현황을 확인하세요.':current==='analytics'?'매출과 비용의 흐름을 분석하세요.':current==='pos'?'테이블 주문부터 결제까지 관리합니다.':current==='kds'?'실시간 주방 주문 및 조리 상태':(resources[current]?.label??'오늘의 운영 업무')}</p></div>{self&&<Badge tone="blue">직원 전용</Badge>}</div>
 {!accessible?<Notice tone="error">이 역할에서 접근할 수 없는 화면입니다. <Link href={'/'+home(role)}>홈으로 이동</Link></Notice>:current==='dashboard'?<Dashboard key={role}/>:current==='analytics'?<Dashboard analysis key={'analysis'+role}/>:current==='pos'?<POS key={store}/>:current==='layout'?<POS layout key={store}/>:current==='kds'?<KDS key={store}/>:current==='my-home'?<SelfHome/>:<ResourcePage key={current+store} resource={current}/>}
 </main></div></div>;
}
