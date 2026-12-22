'use client'
import React,{useEffect,useRef,useState} from 'react'
import Image from 'next/image'
import Link from 'next/link'
import {usePathname,useRouter} from 'next/navigation'
import {supabase} from '@/lib/supabase'

type NavItem={label:string;href:string}
const coachNav:NavItem[]=[
 {label:'Dashboard',href:'/admin'},{label:'Live session',href:'/admin/session'},{label:'Workout builder',href:'/admin/assign-workout'},{label:'Attendance',href:'/admin/attendance'},{label:'Roster',href:'/admin/players'},{label:'Calendar',href:'/admin/calendar'}
]
const coachMore:NavItem[]=[
 {label:'Workout assignments',href:'/admin/assignments'},{label:'Live monitor',href:'/admin/monitor'},{label:'Exercise library',href:'/admin/exercises'},{label:'Player maxes',href:'/admin/maxes'},{label:'Max submissions',href:'/admin/max-submissions'},{label:'Team leaderboard',href:'/admin/leaderboard'},{label:'Coaches',href:'/admin/coaches'},{label:'Account approvals',href:'/admin/account-approvals'}
]
const playerNav:NavItem[]=[{label:'Dashboard',href:'/player/dashboard'},{label:'My workout',href:'/player/workout'},{label:'Upcoming workouts',href:'/player/upcoming-workouts'},{label:'Calendar',href:'/player/calendar'},{label:'Leaderboard',href:'/player/leaderboard'}]
export function EagleShell({role,children}:{role:'coach'|'player';children:React.ReactNode}){
 const pathname=usePathname(),router=useRouter()
 const nav=role==='coach'?coachNav:playerNav
 const root=role==='coach'?'/admin':'/player/dashboard'
 const [open,setOpen]=useState(false),[signingOut,setSigningOut]=useState(false),[error,setError]=useState('')
 const more=useRef<HTMLDivElement>(null)
 useEffect(()=>{setOpen(false)},[pathname])
 useEffect(()=>{
  function close(e:PointerEvent){if(!more.current?.contains(e.target as Node))setOpen(false)}
  function key(e:KeyboardEvent){if(e.key==='Escape')setOpen(false)}
  document.addEventListener('pointerdown',close);document.addEventListener('keydown',key)
  return()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('keydown',key)}
 },[])
 function active(href:string){return pathname===href||(href!==root&&pathname.startsWith(href+'/'))}
 function canLeave(){if(document.querySelector('[data-attendance-saving="true"]')){window.alert('Please wait for attendance to finish saving.');return false}return !document.querySelector('[data-attendance-unsaved="true"]')||window.confirm('Leave attendance without saving your changes?')}
 async function signOut(){
  if(signingOut||!canLeave())return
  setSigningOut(true);setError('')
  try{const {error}=await supabase.auth.signOut();if(error)throw error;router.push('/')}
  catch(e){setError(e instanceof Error?e.message:String(e));setSigningOut(false)}
 }
 return <div className="eagle-shell">
  <header className="eagle-shell-header"><Link className="eagle-brand" href={root} onNavigate={e=>{if(!canLeave())e.preventDefault()}}><Image src="/logo.png" alt="Valley Christian Eagles" width={56} height={44} priority/><span><strong>EAGLE STRENGTH</strong><small>{role==='coach'?'Coach console':'Athlete portal'}</small></span></Link><button className="eagle-logout" disabled={signingOut} onClick={()=>void signOut()}>{signingOut?'Signing out…':'Sign out'}</button></header>
  <nav className="eagle-shell-nav" aria-label={role==='coach'?'Coach navigation':'Athlete navigation'}>
   {nav.map(item=><Link key={item.href} href={item.href} onNavigate={e=>{if(!canLeave())e.preventDefault()}} aria-current={active(item.href)?'page':undefined}>{item.label}</Link>)}
   {role==='coach'&&<div className="eagle-more" ref={more}><button type="button" aria-expanded={open} className={coachMore.some(i=>active(i.href))?'eagle-more-active':''} onClick={()=>setOpen(v=>!v)}>More tools <span aria-hidden="true">▾</span></button>{open&&<div className="eagle-more-panel">{coachMore.map(item=><Link key={item.href} href={item.href} onNavigate={e=>{if(!canLeave())e.preventDefault()}} aria-current={active(item.href)?'page':undefined} onClick={()=>setOpen(false)}>{item.label}</Link>)}</div>}</div>}
  </nav>
  {error&&<p className="eagle-shell-error" role="alert">{error}</p>}
  <div className="eagle-content">{children}</div>
 </div>
}
