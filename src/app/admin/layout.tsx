'use client'
import React,{useEffect,useState} from 'react'
import {usePathname,useRouter} from 'next/navigation'
import {requireAdmin} from '@/lib/admin'
import {EagleShell} from '@/components/eagle-shell'

export default function AdminLayout({children}:{children:React.ReactNode}){
 const router=useRouter(),pathname=usePathname(),isTvPage=pathname==='/admin/session/tv',isRemotePage=pathname==='/admin/session/remote'
 const [ready,setReady]=useState(false),[error,setError]=useState('')
 useEffect(()=>{
  let active=true
  requireAdmin().then(res=>{if(!active)return;if(!res.ok){router.push('/dashboard');return}setReady(true)}).catch(e=>{if(active)setError(e?.message||'Admin check failed')})
  return()=>{active=false}
 },[router])
 if(isTvPage)return <main style={{width:'100vw',height:'100vh',margin:0,padding:0,overflow:'hidden',backgroundColor:'#000',color:'#fff'}}>{ready?children:<div style={{height:'100%',display:'grid',placeItems:'center'}}>{error||'Checking admin access…'}</div>}</main>
 if(!ready)return <main className="eagle-loading" role="status">{error||'Checking admin access…'}</main>
 if(isRemotePage)return <>{children}</>
 return <EagleShell role="coach">{children}</EagleShell>
}
