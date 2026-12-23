'use client';
import {useEffect,useRef,useState} from 'react';
import {Stage,Layer,Group,Rect,Ellipse,Text,Transformer} from 'react-konva';
import type Konva from 'konva';
import {idOf,num,str,type Row} from '@/lib/types';
export default function FloorCanvas({tables,orders,width,height,editable,selected,onSelect,onChange}:{tables:Row[];orders:Row[];width:number;height:number;editable:boolean;selected:string;onSelect:(id:string)=>void;onChange:(row:Row)=>void}){
 const container=useRef<HTMLDivElement>(null),nodes=useRef<Record<string,Konva.Group|null>>({}),transform=useRef<Konva.Transformer>(null),[actual,setActual]=useState(width);
 useEffect(()=>{const el=container.current;if(!el)return;const observer=new ResizeObserver(()=>setActual(Math.min(width,el.clientWidth)));observer.observe(el);return()=>observer.disconnect();},[width]);
 useEffect(()=>{const t=transform.current,node=nodes.current[selected];if(t)t.nodes(editable&&node?[node]:[]);},[selected,editable,tables]);
 const scale=actual/width;
 return <div ref={container} className="floor-canvas"><Stage width={actual} height={height*scale} scaleX={scale} scaleY={scale} onMouseDown={e=>{if(e.target===e.target.getStage())onSelect('');}}><Layer><Rect width={width} height={height} fill="#f1f4f6" cornerRadius={8}/>{tables.map(r=>{
 const id=idOf(r),w=num(r,'width'),h=num(r,'height'),order=orders.find(o=>o.table_id===id),status=str(order??{},'status')||'빈자리',color=status==='빈자리'?'#fff':status==='조리 중'?'#ffedc9':status==='식사 중'?'#d4ece4':status==='결제 대기'?'#eadffa':'#dce8f7',stroke=id===selected?'#234c6f':'#aec0cc';
 return <Group key={id} ref={node=>{nodes.current[id]=node;}} x={num(r,'x')} y={num(r,'y')} rotation={num(r,'rotation')} draggable={editable} onClick={()=>onSelect(id)} onTap={()=>onSelect(id)} onDragEnd={e=>onChange({...r,x:Math.max(0,e.target.x()),y:Math.max(0,e.target.y())})} onTransformEnd={e=>{const node=e.target,sx=node.scaleX(),sy=node.scaleY();node.scaleX(1);node.scaleY(1);onChange({...r,x:Math.max(0,node.x()),y:Math.max(0,node.y()),width:Math.min(600,Math.max(30,w*sx)),height:Math.min(600,Math.max(30,h*sy)),rotation:node.rotation()});}}>
 {r.shape==='원형'?<Ellipse x={w/2} y={h/2} radiusX={w/2} radiusY={h/2} fill={color} stroke={stroke} strokeWidth={2}/>:<Rect width={w} height={h} fill={color} stroke={stroke} strokeWidth={2} cornerRadius={9}/>}
 <Text width={w} y={h/2-20} align="center" text={str(r,'name')} fill="#142c44" fontSize={17} fontStyle="bold"/><Text width={w} y={h/2+3} align="center" text={status+' · '+r.seats+'석'} fill="#546b7c" fontSize={11}/>
 </Group>;})}{editable&&<Transformer ref={transform} rotateEnabled flipEnabled={false} enabledAnchors={['top-left','top-right','bottom-left','bottom-right']} boundBoxFunc={(old,next)=>Math.abs(next.width)<30||Math.abs(next.height)<30?old:next}/>}</Layer></Stage></div>;
}
