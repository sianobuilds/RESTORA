import {db,now,uid} from './db';
import {headquarters,type User,type Row} from '@/lib/types';
export class AppError extends Error {constructor(message:string,readonly status=400){super(message);}}
export function fail(message:string,status=400):never{throw new AppError(message,status);}
export function authenticate(request:Request):User{
 const token=request.headers.get('authorization')?.replace(/^Bearer /,'');
 if(!token)fail('로그인이 필요합니다.',401);
 const row=db().one("SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=? AND s.expires>? AND (u.employee_id IS NULL OR EXISTS(SELECT 1 FROM employees e WHERE e.id=u.employee_id AND e.status='재직'))",token,now());
 if(!row)fail('로그인 시간이 만료되었습니다.',401);
 return row as unknown as User;
}
export function login(id:string){
 const user=db().one("SELECT u.* FROM users u WHERE u.id=? AND (u.employee_id IS NULL OR EXISTS(SELECT 1 FROM employees e WHERE e.id=u.employee_id AND e.status='재직'))",id);
 if(!user)fail('데모 계정을 찾을 수 없습니다.',404);
 const token=uid();db().insert('sessions',{id:token,user_id:id,expires:new Date(Date.now()+12*3600000).toISOString()});
 return {token,user};
}
export function storeScope(user:User,store:string){if(!store||store==='all')fail('매장을 선택해 주세요.');if(!headquarters(user.role_id)&&user.store_id!==store)fail('접근할 수 없는 매장입니다.',403);if(!db().one('SELECT id FROM stores WHERE id=?',store))fail('매장을 찾을 수 없습니다.',404);return store;}
export function rowScope(user:User,table:string,id:string,store?:string):Row{
 const row=db().one(`SELECT * FROM ${table} WHERE id=?`,id);
 if(!row)fail('데이터를 찾을 수 없습니다.',404);
 const sid=String(table==='stores'?row.id:row.store_id);
 storeScope(user,sid);
 if(store&&store!==sid)fail('다른 매장의 데이터입니다.',403);
 return row;
}
