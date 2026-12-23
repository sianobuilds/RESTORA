import type {Repository} from './db';
import {dateKey,roleNames,type Role} from '@/lib/types';
const concepts=[
 {name:'오스테리아 모레',cuisine:'이탈리안 레스토랑',area:'성수',categories:['안티파스티','파스타','피자','메인','디저트'],menus:['부라타 샐러드','카프레제','카르파초','브루스케타','봉골레','까르보나라','라구 탈리아텔레','트러플 리조또','마르게리타','디아볼라','콰트로 포르마지','프로슈토 피자','치킨 밀라네제','채끝 스테이크','연어 구이','포르치니 리조또','티라미수','판나코타','아포가토','젤라토'],ingredients:['토마토','모차렐라','바질','밀가루','파스타면','올리브오일','판체타','파르미지아노','조개','라구 소스','루콜라','발사믹','트러플','쌀','프로슈토']},
 {name:'메종 루미에르',cuisine:'프렌치 비스트로',area:'한남',categories:['스타터','수프','비스트로','플래터','디저트'],menus:['프렌치 어니언 수프','에스카르고','샤퀴테리','니수아즈 샐러드','감자 포타주','버섯 수프','비스크','부야베스','오리 콩피','꼬꼬뱅','뵈프 부르기뇽','스테이크 프리트','라타투이','농어 뫼니에르','크로크 무슈','키슈 로렌','크렘 브륄레','타르트 타탱','마들렌','무스 오 쇼콜라'],ingredients:['오리고기','버터','양파','레드와인','대구','바게트','에멘탈','생크림','베이컨','달팽이','타임','월계수','가지','주키니','초콜릿']},
 {name:'소담 반상',cuisine:'한식 다이닝',area:'광화문',categories:['전채','밥·국','구이','전골','후식'],menus:['육회','도토리묵','해물파전','두부 샐러드','전복 솥밥','버섯 솥밥','육개장','들깨 순두부','한우 불고기','고등어 구이','제육 구이','갈비구이','소고기 전골','낙지 전골','버섯 전골','김치 전골','약과','수정과','식혜','인절미'],ingredients:['한우','쌀','고추장','된장','참기름','김치','전복','낙지','고등어','두부','들깨','대파','간장','당면','찹쌀']},
 {name:'브릭 & 플레임',cuisine:'스테이크하우스',area:'여의도',categories:['애피타이저','샐러드','스테이크','사이드','디저트'],menus:['쉬림프 칵테일','크랩 케이크','버섯 크로스티니','치즈 플래터','시저 샐러드','웨지 샐러드','비트 샐러드','연어 샐러드','립아이','뉴욕 스트립','안심 스테이크','포터하우스','매시드 포테이토','크림 시금치','그릴 아스파라거스','트러플 프라이','치즈케이크','브라우니','애플 크럼블','바닐라 아이스크림'],ingredients:['등심','안심','립아이','감자','시금치','아스파라거스','새우','게살','로메인','블루치즈','베이컨','후추','우스터소스','크림치즈','바닐라']},
 {name:'모닝 사이드',cuisine:'브런치 카페',area:'연남',categories:['브런치','샌드위치','샐러드','커피','디저트'],menus:['에그 베네딕트','프렌치 토스트','팬케이크','아보카도 토스트','치킨 파니니','햄치즈 샌드위치','연어 베이글','크루아상 샌드위치','그린 샐러드','퀴노아 볼','그릭 요거트','시즌 과일 볼','아메리카노','카페라떼','플랫화이트','콜드브루','스콘','당근 케이크','레몬 파운드','휘낭시에'],ingredients:['원두','우유','계란','베이글','식빵','아보카도','버터','메이플시럽','퀴노아','요거트','블루베리','바나나','햄','크루아상','아몬드']},
 {name:'라이스 & 웍',cuisine:'아시안 레스토랑',area:'용산',categories:['스타터','누들','라이스','웍','음료'],menus:['스프링롤','사테','쏨땀','딤섬','팟타이','쌀국수','미고랭','탄탄면','나시고랭','카레라이스','카오팟','하이난 치킨라이스','마파두부','칠리 새우','바질 닭고기','몽골리안 비프','망고 스무디','타이 밀크티','라임 소다','코코넛 주스'],ingredients:['쌀국수','쌀','피쉬소스','코코넛밀크','라임','팟타이 소스','새우','닭고기','숙주','고수','땅콩','두부','카레 페이스트','칠리','망고']}
];
const common=['양배추','당근','마늘','양상추','오이','피망','레몬','양송이','설탕','소금','식용유','닭가슴살','우유','달걀','밀가루','탄산수','생수','꿀','사과','소스 베이스'];
const names=['김서준','이하윤','박민재','정수아','최지우','윤도윤','한예린','오지훈','임나은','장유진','서준영','신채원','권서연','문현우','조유나','배시우'];
export function seed(repo:Repository){
 let state=12345;
 const rand=()=>{state=(state*1664525+1013904223)>>>0;return state/4294967296;};
 const int=(a:number,b:number)=>Math.floor(rand()*(b-a+1))+a;
 const day=(offset:number)=>dateKey(new Date(Date.now()+offset*86400000));
 const instant=(date:string,hour:number,minute=0)=>new Date(date+'T'+String(hour).padStart(2,'0')+':'+String(minute).padStart(2,'0')+':00+09:00').toISOString();
 repo.insert('organizations',{id:'restora',name:'RESTORA'});
 for(const [id,name] of Object.entries(roleNames))repo.insert('roles',{id,name});
 for(let s=0;s<concepts.length;s++){
  const c=concepts[s],sid='S'+(s+1),staff=12+s%5,opens=s===4?'08:00':'11:00',closes=s===4?'19:00':'22:00';
  const put=(table:string,row:Record<string,string|number|null>)=>repo.insert(table,{store_id:sid,...row});
  repo.insert('stores',{id:sid,organization_id:'restora',name:c.name,cuisine:c.cuisine,address:'서울 '+c.area+' (가상 매장)',opens,closes,target:900000+s*160000,rent:2700000+s*300000,status:s%3===2?'영업 전':'영업 중'});
  put('floor_plans',{id:sid+'-floor',name:'메인 홀',width:900,height:560});
  for(let t=0;t<12+s;t++)put('dining_tables',{id:sid+'-T'+t,floor_id:sid+'-floor',name:'T'+String(t+1).padStart(2,'0'),zone:t<8?'메인 홀':'창가',shape:t%3===0?'원형':'사각형',seats:t%3===0?2:4,x:35+t%5*170,y:40+Math.floor(t/5)*165,width:114,height:88,rotation:0});
  put('discounts',{id:sid+'-discount',name:'단골 할인',rate:10});
  put('notices',{id:sid+'-notice',title:'이번 주 운영 안내',content:'입고 검수와 마감 체크리스트를 확인해 주세요.',created:instant(day(-2),10)});
  put('payroll_rules',{id:sid+'-rules'});
  for(let e=0;e<staff;e++){
   const eid=sid+'-E'+e;
   put('employees',{id:eid,name:names[(e+s*2)%names.length],position:e===0?'점장':e===1?'홀 매니저':e<5?'조리 직원':'서비스 직원',kind:e<5?'정규직':e%2?'아르바이트':'계약직',pay_type:e<5?'월급제':'시급제',wage:e<5?2800000+e*110000:int(110,145)*100,joined:day(-220-e*13),portal_role:e===0?'매장 관리자':e===1?'POS 직원':e===2?'주방 직원':'일반 직원'});
   put('employment_contracts',{id:eid+'-contract',employee_id:eid,title:'표준 근로계약서',start:day(-120),end:day(245),document:'근무 장소 '+c.name+'\n근무시간 및 휴게시간은 승인된 근무표에 따름\n급여는 직원 기준정보에 따름\n시연용 가상 근로계약서',status:'서명 대기'});
   for(let d=-90;d<=31;d++){
    if((d+e+s)%7===0||(d+e+s+1)%7===0)continue;
    const date=day(d),start=e%3===0?'10:00':'12:00',end=e%3===0?'18:00':'20:00';
    put('shifts',{id:eid+'-shift'+d,employee_id:eid,date,start,end,break_minutes:60,team:e<5?'주방':'홀'});
    if(d<0)put('attendance',{id:eid+'-att'+d,employee_id:eid,date,clock_in:start,clock_out:end,break_minutes:60,status:'정상'});
   }
  }
  for(const [role,ei] of [['manager',0],['pos',1],['kitchen',2],['employee',5]] as const){
    repo.insert('users',{id:role+'-'+sid,role_id:role,store_id:sid,employee_id:sid+'-E'+ei,name:names[(ei+s*2)%names.length]});
  }
  const ingredients=[...new Set([...c.ingredients,...common])];
  const stock=ingredients.map((name,i)=>({id:sid+'-I'+i,name,unit:i%7===0?'EA':i%5===0?'L':'kg',cost:int(40,220)*100,quantity:120+i%8,safety:12+i%3*3}));
  for(const [i,item] of stock.entries()){
    put('ingredients',{id:item.id,name:item.name,category:i<15?'핵심 식재료':'공통 식재료',unit:item.unit,unit_cost:item.cost});
    put('inventory',{id:item.id+'-inv',ingredient_id:item.id,quantity:item.quantity,safety:item.safety,expires:day(20+i%15)});
    put('inventory_movements',{id:item.id+'-open',ingredient_id:item.id,quantity:item.quantity,kind:'기초 재고',unit_cost:item.cost,reference:'seed',created:instant(day(-91),8)});
  }
  for(let j=0;j<3;j++){
   const sup=sid+'-SUP'+j;
   put('suppliers',{id:sup,name:[c.area+' 신선유통','한결 식자재','푸른 농산'][j],contact:'070-0000-'+String(s*10+j).padStart(4,'0'),category:['신선식품','종합 식자재','농산물'][j]});
   for(let i=j;i<stock.length;i+=3)put('supplier_items',{id:sup+'-'+i,supplier_id:sup,ingredient_id:stock[i].id,price:stock[i].cost});
  }
  c.categories.forEach((name,i)=>put('menu_categories',{id:sid+'-C'+i,name}));
  const menus=c.menus.map((name,i)=>{
    const mid=sid+'-M'+i,price=int(120,280)*100+(s===3?18000:s===4?-5000:0),category=Math.floor(i/4);
    put('menu_items',{id:mid,category_id:sid+'-C'+category,name,price,available_from:opens,available_to:closes,station:category===4?'음료·디저트':'메인'});
    put('menu_options',{id:mid+'-opt',menu_id:mid,name:'추가 토핑',price:2000});
    put('recipes',{id:mid+'-recipe',menu_id:mid});
    const bom=[0,1,2].map((v)=>{const index=(i*2+v*7)%stock.length;const quantity=stock[index].unit==='EA'?1:0.08+v*0.04;put('recipe_items',{id:mid+'-bom'+v,recipe_id:mid+'-recipe',ingredient_id:stock[index].id,quantity});return {index,quantity};});
    return {id:mid,name,price,bom,cost:bom.reduce((a,b)=>a+b.quantity*stock[b.index].cost,0)};
  });
  for(let d=-90;d<=-1;d++){
   const date=day(d);
   if(d%5===0){
    for(let j=0;j<3;j++){
     const po=sid+'-PO'+d+'-'+j;
     put('purchase_orders',{id:po,supplier_id:sid+'-SUP'+j,status:'입고 완료',created:instant(date,8),note:'정기 발주'});
     for(let i=j;i<stock.length;i+=3){
      const item=stock[i],qty=item.unit==='EA'?int(12,30):int(5,12),pid=po+'-'+i;
      put('purchase_order_items',{id:pid,purchase_id:po,ingredient_id:item.id,quantity:qty,received:qty,unit_cost:item.cost});
      put('goods_receipts',{id:pid+'-GR',purchase_id:po,item_id:pid,quantity:qty,unit_cost:item.cost,status:'확정',created:instant(date,9)});
      put('inventory_movements',{id:pid+'-MV',ingredient_id:item.id,quantity:qty,kind:'입고',unit_cost:item.cost,reference:pid+'-GR',created:instant(date,9)});
      item.quantity+=qty;
     }
    }
   }
   let sales=0,orderCount=0;
   for(let o=0;o<int(22,34)+s;o++){
    const oid=sid+'-O'+d+'-'+o,created=instant(date,int(s===4?8:11,s===4?18:21),int(0,59));
    put('orders',{id:oid,table_id:sid+'-T'+o%(12+s),status:'결제 완료',created,closed:created,guests:int(1,4)});
    let total=0;
    for(let n=0;n<int(1,4);n++){
     const menu=menus[int(0,menus.length-1)],quantity=int(1,3),itemId=oid+'-I'+n;
     put('order_items',{id:itemId,order_id:oid,menu_id:menu.id,name:menu.name,quantity,price:menu.price,cost:menu.cost,status:'서빙 완료'});
     for(const b of menu.bom){
      const item=stock[b.index],amount=b.quantity*quantity;
      put('consumption',{id:itemId+'-'+b.index,item_id:itemId,ingredient_id:item.id,quantity:amount,unit_cost:item.cost});
      put('inventory_movements',{id:itemId+'-MV'+b.index,ingredient_id:item.id,quantity:-amount,kind:'판매 차감',unit_cost:item.cost,reference:itemId,created});
      item.quantity-=amount;
     }
     total+=menu.price*quantity;
    }
    put('payments',{id:oid+'-P',order_id:oid,method:o%5===0?'현금':'카드 시뮬레이션',amount:total,created});
    sales+=total;orderCount++;
   }
   put('daily_closings',{id:sid+'-close'+d,date,sales,orders:orderCount,created:instant(date,22)});
  }
  for(const [i,item] of stock.entries()){
    const desired=i%9===0?item.safety-3:item.safety+int(10,80);
    const delta=desired-item.quantity;
    put('inventory_movements',{id:item.id+'-count',ingredient_id:item.id,quantity:delta,kind:'재고 실사',unit_cost:item.cost,reference:'seed',note:'시연 실사 기초 재고 확정',created:instant(day(-1),23)});
    repo.update('inventory',item.id+'-inv',{quantity:desired});
  }
 }
 for(const role of ['super','operations','hr'] as Role[])repo.insert('users',{id:role,role_id:role,store_id:null,employee_id:null,name:roleNames[role]});
}
