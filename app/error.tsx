'use client';
import Link from 'next/link';
export default function ErrorPage({reset}:{reset:()=>void}){return <main className="route-message"><h1>화면을 불러오지 못했습니다.</h1><button className="button primary" onClick={reset}>다시 불러오기</button><Link href="/" className="button">홈으로</Link></main>;}
