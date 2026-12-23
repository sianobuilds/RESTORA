import {Workspace} from '@/components/workspace';
export default async function Page({params}:{params:Promise<{slug?:string[]}>}){
 const page=(await params).slug?.[0]??'home';
 return <Workspace page={page}/>;
}
