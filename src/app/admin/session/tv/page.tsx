'use client'
import React,{useEffect,useMemo,useRef,useState} from 'react'
import Link from 'next/link'
import {useLiveTraining} from '@/lib/live-training-sync'
import {activeTrainingSession,buildTimeline,project} from '@/lib/live-training'
import {useRoomSound} from '@/lib/live-training-audio'
import {RoomDisplay} from '../components/room-display'
import '../live-training.css'

export default function SessionTvPage(){
 const sync=useLiveTraining(),root=useRef<HTMLElement|null>(null),[full,setFull]=useState(false)
 const session=activeTrainingSession(sync.row?.payload)
 const steps=useMemo(()=>session?buildTimeline(session):[],[session])
 const view=session?project(steps,session.clock,sync.now):null
 const sound=useRoomSound(view,sync.stale)
 useEffect(()=>{const handle=()=>setFull(!!document.fullscreenElement);document.addEventListener('fullscreenchange',handle);return()=>document.removeEventListener('fullscreenchange',handle)},[])
 async function toggle(){try{if(document.fullscreenElement)await document.exitFullscreen();else await root.current?.requestFullscreen()}catch{/* browser may deny fullscreen */}}
 return <main ref={root} className="es-tv">
  <header className="es-tv-header"><div className="es-brand"><img src="/logo.png" alt="" /><div><strong>EAGLE STRENGTH</strong><small>VALLEY CHRISTIAN FOOTBALL</small></div></div><div className="es-tv-headright"><div><strong>{session?.workout.title||'Live training'}</strong><small>{session?.workout.team_level||'Waiting for session'}{sync.scope==='preview'?' · PREVIEW':''}</small></div><span className={'es-tv-sync '+(sync.stale?'delayed':'')}>{sync.stale?'Sync delayed':'Connected'}</span><div className="es-audio-controls"><button className={sound.enabled?'es-sound-on':'es-sound-off'} aria-pressed={sound.enabled} disabled={sound.loading} onClick={()=>sound.enabled?sound.mute():void sound.enable()}>{sound.loading?'Enabling…':sound.enabled?'♪ Sound on · Mute':'♪ Enable sound'}</button>{sound.enabled&&<button onClick={sound.test}>Test sound</button>}</div><button onClick={toggle}>{full?'Exit fullscreen':'Fullscreen'}</button><Link href="/admin/session">Coach controls</Link></div></header>
  {sound.error&&<div className="es-audio-error" role="status">{sound.error}</div>}
  {sync.loading?<div className="es-tv-idle">Connecting to session…</div>:sync.error&&!session?<div className="es-tv-idle" role="alert">Connection failed: {sync.error}</div>:session&&view?<RoomDisplay session={session} state={view} steps={steps} scope={sync.scope} stale={sync.stale}/>:<div className="es-tv-idle"><h1>Ready for training</h1><p>Waiting for the coach to prepare the next workout.</p></div>}
 </main>
}
