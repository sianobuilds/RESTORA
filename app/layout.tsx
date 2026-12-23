import type {Metadata} from 'next';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import './global.css';
export const metadata:Metadata={title:'RESTORA | 외식업 통합 ERP',description:'다점포 외식업 운영 관리 데모',robots:{index:false,follow:false}};
export default function Layout({children}:{children:React.ReactNode}){
 return <html lang="ko"><body>{children}</body></html>;
}
