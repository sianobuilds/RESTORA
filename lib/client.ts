'use client';
import {create} from 'zustand';
import type {User,Row} from './types';
type Session={token:string;user:User|null;stores:Row[];store:string;setSession:(token:string,user:User,stores:Row[])=>void;setStore:(store:string)=>void;clear:()=>void};
export const useSession=create<Session>(set=>({token:'',user:null,stores:[],store:'',setSession:(token,user,stores)=>{sessionStorage.setItem('restora-token',token);const previous=sessionStorage.getItem('restora-store');const selected=user.store_id??(stores.some(s=>s.id===previous)?previous:stores[0]?.id)??'';set({token,user,stores,store:String(selected)});},setStore:store=>{sessionStorage.setItem('restora-store',store);set({store});},clear:()=>{sessionStorage.removeItem('restora-token');sessionStorage.removeItem('restora-store');set({token:'',user:null,stores:[],store:''});}}));
function headers(token?:string){return {'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})};}
export async function get<T>(params:Record<string,string>,token=useSession.getState().token,signal?:AbortSignal):Promise<T>{
 const response=await fetch('/api/restora?'+new URLSearchParams(params),{headers:headers(token),cache:'no-store',signal});
 const data=await response.json();if(!response.ok)throw new Error(data.error??'조회에 실패했습니다.');return data;
}
const persistedActions=['order','pay','cancel_order','ticket','receive'];
type Pending={id:string;fingerprint:string};
function pendingKey(action:string,store:string){return 'restora-pending:'+action+':'+store;}
function readPending(action:string,store:string):Pending|undefined{
 try{const value=sessionStorage.getItem(pendingKey(action,store));if(!value)return;const p=JSON.parse(value) as Pending;const [token]=JSON.parse(p.fingerprint);if(token===useSession.getState().token)return p;}catch{/* ignore an invalid or expired browser record */}
}
export function pendingActions(store:string,actions:string[]){return actions.filter(action=>readPending(action,store));}
export function pendingPosActions(store:string){return pendingActions(store,['order','pay','cancel_order']);}
export async function retryPending(action:string,store:string){
 const previous=readPending(action,store);
 if(!previous)throw new Error('재시도할 미확인 요청이 없습니다.');
 const [, , ,body]=JSON.parse(previous.fingerprint);
 return act(action,body,store,previous.id);
}
export async function act<T=unknown>(action:string,body:Record<string,unknown>={},store=useSession.getState().store,requestId=crypto.randomUUID()):Promise<T>{
 const token=useSession.getState().token,persistent=persistedActions.includes(action);
 let fingerprint=JSON.stringify([token,action,store,body]);
 const key=pendingKey(action,store),previous=persistent?readPending(action,store):undefined;
 if(previous){
  const [, , ,oldBody]=JSON.parse(previous.fingerprint);
  // A successful but unacknowledged first order may appear in the next poll.
  // The retry must retain the original payload and request identifier.
  const sameOrder=action==='order'&&JSON.stringify({...oldBody,order_id:undefined})===JSON.stringify({...body,order_id:undefined});
  if(previous.fingerprint!==fingerprint&&!sameOrder)throw new Error('서버 처리 결과를 확인하지 못한 이전 요청이 있습니다. 먼저 이전 요청을 재시도하세요.');
  requestId=previous.id;body=oldBody;fingerprint=previous.fingerprint;
 }
 if(persistent)sessionStorage.setItem(key,JSON.stringify({fingerprint,id:requestId}));
 const payload=JSON.stringify({action,store,request_id:requestId,body});
 let response:Response;
 try{response=await fetch('/api/restora',{method:'POST',headers:headers(token),body:payload});}
 catch{await new Promise(resolve=>setTimeout(resolve,350));response=await fetch('/api/restora',{method:'POST',headers:headers(token),body:payload});}
 const data=await response.json();
 if(response.status<500)sessionStorage.removeItem(key);
 if(!response.ok)throw new Error(data.error??'처리하지 못했습니다.');
 sessionStorage.removeItem(key);
 return data;
}
export async function download(params:Record<string,string>){
 const response=await fetch('/api/restora?'+new URLSearchParams({view:'export',...params}),{headers:headers(useSession.getState().token)});
 if(!response.ok)throw new Error((await response.json()).error??'다운로드에 실패했습니다.');
 const blob=await response.blob(),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='restora-'+params.resource+'.'+params.format;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
