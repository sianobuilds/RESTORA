import {managers,people,type Role} from './types';
export type Field={key:string;label:string;type?:'number'|'date'|'time'|'month'|'textarea'|'select'|'boolean';options?:string[];ref?:string;required?:boolean;min?:number;max?:number;default?:string|number;readonly?:boolean};
export type Resource={label:string;group:string;read:Role[];write?:Role[];fields:Field[];own?:boolean;allowDelete?:boolean};
const all:Role[]=['super','operations','hr','manager','pos','kitchen','employee'];
const ops:Role[]=[...managers,'pos','kitchen'];
const f=(key:string,label:string,type?:Field['type'],extra:Partial<Field>={}):Field=>({key,label,type,required:true,...extra});
const ref=(key:string,label:string,resource:string)=>f(key,label,'select',{ref:resource});
const select=(key:string,label:string,options:string[],defaultValue?:string)=>f(key,label,'select',{options,default:defaultValue??options[0]});
const text=(key:string,label:string,required=true)=>f(key,label,undefined,{required});
const number=(key:string,label:string,defaultValue=0,min=0,max?:number)=>f(key,label,'number',{default:defaultValue,min,max});
const date=(key:string,label:string)=>f(key,label,'date');
const time=(key:string,label:string,defaultValue:string)=>f(key,label,'time',{default:defaultValue});
const group={store:'매장 운영',stock:'재고 · 구매',hr:'인사 · 근태',finance:'급여 · 회계',self:'내 업무',system:'설정'};
export const resources:Record<string,Resource>={
 stores:{label:'매장 관리',group:group.store,read:['super','operations','hr','manager'],write:['super','operations','manager'],fields:[text('name','매장명'),text('cuisine','업종'),text('address','주소',false),time('opens','오픈','11:00'),time('closes','마감','22:00'),number('target','일 목표 매출',1000000),number('rent','월 고정비',3000000)]},
 menu_categories:{label:'메뉴 카테고리',group:group.store,read:ops,write:managers,allowDelete:true,fields:[text('name','카테고리명')]},
 menu_items:{label:'메뉴 관리',group:group.store,read:ops,write:managers,allowDelete:true,fields:[ref('category_id','카테고리','menu_categories'),text('name','메뉴명'),number('price','판매가',15000),f('sold_out','품절','boolean',{default:0}),f('active','판매 활성','boolean',{default:1}),time('available_from','판매 시작','00:00'),time('available_to','판매 종료','23:59'),text('station','주방 구역')]},
 menu_options:{label:'메뉴 옵션',group:group.store,read:ops,write:managers,allowDelete:true,fields:[ref('menu_id','메뉴','menu_items'),text('name','옵션'),number('price','추가 금액',1000)]},
 discounts:{label:'할인 정책',group:group.store,read:[...managers,'pos'],write:managers,allowDelete:true,fields:[text('name','정책명'),number('rate','할인율 (%)',10,0,100),f('active','활성','boolean',{default:1})]},
 floor_plans:{label:'배치 구역 설정',group:group.store,read:ops,write:managers,allowDelete:true,fields:[text('name','배치명'),number('width','너비',900,300,2000),number('height','높이',560,200,1600)]},
 dining_tables:{label:'테이블 관리',group:group.store,read:ops,write:managers,allowDelete:true,fields:[ref('floor_id','배치','floor_plans'),text('name','테이블 번호'),text('zone','구역'),select('shape','모양',['사각형','원형']),number('seats','좌석 수',4,1,50),number('x','X 좌표',40),number('y','Y 좌표',40),number('width','너비',110,30,600),number('height','높이',80,30,600),number('rotation','회전',0,-360,360)]},
 notices:{label:'공지사항',group:group.store,read:all,write:managers,allowDelete:true,fields:[text('title','제목'),f('content','내용','textarea')]},
 daily_closings:{label:'일일 마감 보고서',group:group.store,read:[...managers,'hr'],fields:[date('date','영업 일자'),number('sales','순매출'),number('orders','주문 건수'),text('created','마감 시각')]},
 ingredients:{label:'식자재 마스터',group:group.stock,read:managers,write:managers,allowDelete:true,fields:[text('name','식자재명'),text('category','분류'),select('unit','기준 단위',['kg','g','L','ml','EA']),number('unit_cost','기준 단가',1000)]},
 recipes:{label:'메뉴 레시피',group:group.stock,read:managers,write:managers,allowDelete:true,fields:[ref('menu_id','메뉴','menu_items')]},
 recipe_items:{label:'레시피 BOM',group:group.stock,read:managers,write:managers,allowDelete:true,fields:[ref('recipe_id','레시피','recipes'),ref('ingredient_id','식자재','ingredients'),number('quantity','기준 단위 소요량',0.1,0.0001)]},
 inventory:{label:'매장 재고',group:group.stock,read:managers,write:managers,fields:[{...ref('ingredient_id','식자재','ingredients'),readonly:true},{...number('quantity','현재 수량'),readonly:true},number('safety','안전재고',10),f('expires','유통기한','date',{required:false})]},
 inventory_movements:{label:'재고 변동 원장',group:group.stock,read:managers,fields:[ref('ingredient_id','식자재','ingredients'),number('quantity','변동량'),text('kind','유형'),number('unit_cost','단가'),text('reference','참조'),text('note','메모',false),text('created','일시')]},
 suppliers:{label:'공급업체',group:group.stock,read:managers,write:managers,allowDelete:true,fields:[text('name','업체명'),text('contact','연락처'),text('category','분류')]},
 supplier_items:{label:'공급업체 품목',group:group.stock,read:managers,write:managers,allowDelete:true,fields:[ref('supplier_id','공급업체','suppliers'),ref('ingredient_id','식자재','ingredients'),number('price','계약 단가',1000)]},
 purchase_orders:{label:'발주 관리',group:group.stock,read:[...managers,'hr'],fields:[ref('supplier_id','공급업체','suppliers'),text('status','상태'),text('created','발주일'),text('note','발주 메모',false)]},
 goods_receipts:{label:'입고 · 반품 이력',group:group.stock,read:[...managers,'hr'],fields:[ref('purchase_id','발주번호','purchase_orders'),number('quantity','검수 수량'),number('unit_cost','입고 단가'),text('status','상태'),text('created','일시'),text('note','검수 메모',false)]},
 invoices:{label:'거래명세서 OCR',group:group.stock,read:[...managers,'hr'],fields:[ref('purchase_id','발주번호','purchase_orders'),text('filename','파일명'),f('content','검수 내용','textarea'),text('status','상태'),text('created','등록일')]},
 stock_transfers:{label:'매장 간 재고 이동',group:group.stock,read:managers,fields:[ref('destination_id','받는 매장','stores'),ref('ingredient_id','출고 식자재','ingredients'),ref('destination_ingredient_id','입고 식자재','ingredients'),number('quantity','이동 수량'),text('status','상태'),text('created','요청일')]},
 employees:{label:'직원 관리',group:group.hr,read:people,write:people,fields:[text('name','이름'),text('position','직급'),select('portal_role','데모 권한',['일반 직원','매장 관리자','POS 직원','주방 직원']),select('kind','고용형태',['정규직','계약직','아르바이트']),select('pay_type','급여 구분',['시급제','월급제']),number('wage','시급 / 월급',12000),date('joined','입사일'),f('left_date','퇴사일','date',{required:false}),select('status','직원 상태',['재직','휴직','퇴사']),number('leave_balance','잔여 휴가',15)]},
 employment_contracts:{label:'근로계약서',group:group.hr,read:[...people,'pos','kitchen','employee'],write:people,own:true,fields:[ref('employee_id','직원','employees'),text('title','계약서 제목'),date('start','계약 시작일'),date('end','계약 종료일'),f('document','계약서 본문','textarea',{default:'근무 장소 및 업무:\n근무시간 및 휴게시간:\n임금 및 지급일:\n기타 근로조건:'})]},
 employee_documents:{label:'직원 문서',group:group.hr,read:[...people,'pos','kitchen','employee'],write:people,own:true,allowDelete:true,fields:[ref('employee_id','직원','employees'),text('title','문서명'),f('content','문서 내용','textarea')]},
 shifts:{label:'근무표',group:group.hr,read:[...people,'pos','kitchen','employee'],write:people,own:true,allowDelete:true,fields:[ref('employee_id','직원','employees'),date('date','근무일'),time('start','시작','10:00'),time('end','종료','18:00'),number('break_minutes','휴게 (분)',60,0,600),select('team','근무조',['홀','주방','관리'])]},
 attendance:{label:'출퇴근 · 근태',group:group.hr,read:[...people,'pos','kitchen','employee'],own:true,fields:[ref('employee_id','직원','employees'),date('date','근무일'),text('clock_in','출근'),text('clock_out','퇴근',false),number('break_minutes','휴게 (분)'),text('status','상태')]},
 attendance_requests:{label:'근태 수정 요청',group:group.hr,read:[...people,'pos','kitchen','employee'],own:true,fields:[ref('employee_id','직원','employees'),date('date','근무일'),time('clock_in','수정 출근','10:00'),time('clock_out','수정 퇴근','18:00'),text('reason','사유'),text('status','상태')]},
 leave_requests:{label:'휴가 신청 · 승인',group:group.hr,read:[...people,'pos','kitchen','employee'],own:true,fields:[ref('employee_id','직원','employees'),date('start','시작일'),date('end','종료일'),text('reason','사유'),text('status','상태')]},
 payroll_rules:{label:'급여 계산 설정',group:group.finance,read:people,write:people,fields:[number('overtime','연장 배율',1.5),number('night','야간 가산율',0.5),number('holiday','휴일 가산율',0.5),number('deduction','시연용 공제율 (%)',8,0,100)]},
 payroll:{label:'급여 정산 · 명세서',group:group.finance,read:[...people,'pos','kitchen','employee'],own:true,fields:[ref('employee_id','직원','employees'),f('month','정산 월','month'),number('hours','총 근무시간'),number('overtime_hours','연장'),number('night_hours','야간'),number('holiday_hours','휴일'),number('base','기본급'),number('allowance','수당'),number('deduction','공제'),number('net','실지급액'),text('status','상태'),text('finalized','확정 일시',false)]},
 payments:{label:'결제 내역',group:group.finance,read:[...managers,'hr','pos'],fields:[text('order_id','주문번호'),text('method','수단'),number('amount','금액'),text('status','상태'),text('created','결제일')]},
 refunds:{label:'환불 내역',group:group.finance,read:[...managers,'hr','pos'],fields:[text('payment_id','결제번호'),number('amount','환불액'),text('kind','유형'),text('note','사유'),text('created','일시')]},
 audit_logs:{label:'업무 변경 이력',group:group.system,read:['super','operations','hr','manager'],fields:[text('user_id','처리자'),text('action','업무'),text('entity_id','대상'),text('detail','변경 내용'),text('created','처리일')]},
};
export const canRead=(role:Role,key:string)=>resources[key]?.read.includes(role)??false;
export const canWrite=(role:Role,key:string)=>resources[key]?.write?.includes(role)??false;
export const isSelfRole=(role:Role)=>['pos','kitchen','employee'].includes(role);
