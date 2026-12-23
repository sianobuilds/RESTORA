'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {act,get,useSession} from '@/lib/client';
export function useQuery<T>(params:Record<string,string>,interval=0){
 const token=useSession(s=>s.token),[result,setResult]=useState<{key:string;data?:T;error:string}>(),generation=useRef(0);
 const key=JSON.stringify(params),queryKey=key+'|'+token;
 const refresh=useCallback(async()=>{
  const current=++generation.current;
  try{const data=await get<T>(JSON.parse(key),token);if(current===generation.current)setResult({key:queryKey,data,error:''});}
  catch(e){if(current===generation.current)setResult(old=>({key:queryKey,data:old?.key===queryKey?old.data:undefined,error:e instanceof Error?e.message:'조회 오류'}));}
 },[key,token,queryKey]);
 const invalidate=useCallback(()=>{generation.current++;},[]);
 useEffect(()=>{void refresh();const timer=interval?setInterval(refresh,interval):undefined;return()=>{invalidate();clearInterval(timer);};},[refresh,interval,invalidate]);
 return {data:result?.key===queryKey?result.data:undefined,error:result?.key===queryKey?result.error:'',loading:result?.key!==queryKey,refresh};
}
export function useAction(refresh?:()=>void){
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),lock=useRef(false);
 async function run(action:string,body:Record<string,unknown>={},store?:string){
  if(lock.current)return false;
  lock.current=true;setBusy(true);setError('');setMessage('');
  try{await act(action,body,store);setMessage('처리되었습니다.');refresh?.();return true;}
  catch(e){setError(e instanceof Error?e.message:'처리 오류');return false;}
  finally{lock.current=false;setBusy(false);}
 }
 return {run,busy,error,message};
}
