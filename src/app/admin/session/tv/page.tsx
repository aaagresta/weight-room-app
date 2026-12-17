'use client'
import {workoutBlockLabel,type WorkoutBlock} from '@/lib/workout-blocks'
import {useEffect,useState,useRef} from 'react'
import Link from 'next/link'
import {supabase} from '../../../../lib/supabase'
type Pod={podName:string;rackName:string;players:{id:string;first_name:string;last_name:string}[]}
type Session={id:string;session_date:string;team:string|null;timer_seconds:number;timer_running:boolean;pods:Pod[];workout_id:string|null;updated_at:string}
type Workout={id:string;title:string;team_level:string;workout_data:{exercises:{name:string;block?:WorkoutBlock;mode?:string;sets:{targetReps:number;useMax:boolean;percent:number|null;targetSeconds?:number;targetDistance?:number}[]}[]}}
export default function SessionTvPage(){
 const [session,setSession]=useState<Session|null>(null)
 const [workout,setWorkout]=useState<Workout|null>(null)
 const [loading,setLoading]=useState(true)
 const [message,setMessage]=useState('')
 const [lastSync,setLastSync]=useState(0)
 const [now,setNow]=useState(0)
 const [full,setFull]=useState(false)
 const screen=useRef<HTMLElement|null>(null)
 useEffect(()=>{
  let active=true,busy=false
  let loadedWorkoutId:string|null=null
  async function refresh(){
   if(busy)return;busy=true
   try{
    const {data,error}=await supabase.from('live_room_sessions').select('id,session_date,team,timer_seconds,timer_running,pods,workout_id,updated_at').order('updated_at',{ascending:false}).limit(1).maybeSingle()
    if(!active)return
    if(error)throw error
    const next=data as Session|null
    setSession(next);setLastSync(Date.now());setNow(Date.now())
    if(!next?.workout_id){setWorkout(null);loadedWorkoutId=null}
    else if(loadedWorkoutId!==next.workout_id){
     setWorkout(null)
     const result=await supabase.from('daily_workouts').select('id,title,team_level,workout_data').eq('id',next.workout_id).maybeSingle()
     if(!active)return
     if(result.error)throw result.error
     setWorkout(result.data as Workout|null);loadedWorkoutId=next.workout_id
    }
    setMessage('')
   }catch(e){if(active)setMessage('Unable to refresh session. Display may be out of date.')}
   finally{busy=false;if(active)setLoading(false)}
  }
  void refresh()
  const poll=window.setInterval(()=>void refresh(),1500)
  const clock=window.setInterval(()=>setNow(Date.now()),250)
  const onFull=()=>setFull(!!document.fullscreenElement)
  document.addEventListener('fullscreenchange',onFull)
  return()=>{active=false;window.clearInterval(poll);window.clearInterval(clock);document.removeEventListener('fullscreenchange',onFull)}
 },[])
 const pods=session?.pods||[]
 const exercises=workout?.workout_data?.exercises||[]
 // Coach console writes remaining seconds every second. Display that authoritative value;
 // never create a second timer writer or restart a completed timer.
 const seconds=Math.max(0,Math.floor(session?.timer_seconds??0))
 const stale=!!message||(lastSync>0&&now-lastSync>6000)||(!!session?.timer_running&&now-Date.parse(session.updated_at)>6000)
 const time=String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0')
 async function toggleFull(){try{if(document.fullscreenElement)await document.exitFullscreen();else await screen.current?.requestFullscreen()}catch{setMessage('Fullscreen unavailable; use your browser fullscreen option.')}}
 return <main ref={screen} className="tv-room">
  <header className="tv-header"><div><small>VALLEY CHRISTIAN • EAGLE STRENGTH</small><h1>Weight Room Live</h1></div><div className="tv-meta">{session?.team||'All teams'} · {session?.session_date||'No session'}<br/><span>{stale?'Sync delayed':loading?'Connecting…':'Display connected'}</span></div><div className="tv-links"><button onClick={()=>void toggleFull()}>{full?'Exit fullscreen':'Fullscreen'}</button><Link href="/admin/session">Coach controls</Link></div></header>
  {message&&<p role="status" className="tv-warning">{message}</p>}
  {loading?<p>Loading session…</p>:!session?<p>No live session found. Open coach controls to begin.</p>:<>
   <section className="tv-strip"><div className={'tv-timer '+(seconds===0?'tv-ended':'')}><small>INTERVAL TIMER</small><strong>{time}</strong><span>{stale?'SYNC DELAYED':seconds===0?'ROTATE RACKS':session.timer_running?'RUNNING':'PAUSED'}</span></div><div className="tv-summary"><small>ASSIGNED WORKOUT</small><h2>{workout?.title||'No workout selected'}</h2><div>{workout?.team_level||session.team||'All teams'} · {exercises.length} exercises</div><div className="tv-counts"><span><b>{pods.length}</b> racks</span><span><b>{pods.reduce((n,p)=>n+(p.players?.length||0),0)}</b> assigned athletes</span></div></div></section>
   <div className="tv-main"><section className="tv-workout"><h2>Workout prescription</h2>{!exercises.length?<p>No exercises selected.</p>:exercises.map((ex,i)=><div key={i} className="tv-ex">{ex.block&&(i===0||exercises[i-1].block?.id!==ex.block.id)&&<span style={{fontWeight:800,color:'#735719'}}>{workoutBlockLabel(ex.block)}</span>}<strong>{ex.name}</strong><span>{(ex.sets||[]).map(s=>ex.mode==='timed'||ex.mode==='duration'?(s.targetSeconds??s.targetReps)+' sec':ex.mode==='distance'?(s.targetDistance??s.targetReps)+' yd':s.targetReps+' reps'+(s.useMax&&s.percent!==null?' @ '+s.percent+'%':'')).join(' · ')}</span></div>)}</section>
   <section className="tv-board"><h2>Rack assignments</h2><div className="tv-racks">{pods.map(p=><article key={p.podName}><header><strong>{p.rackName}</strong><small>{p.podName} · {p.players?.length||0}</small></header>{!p.players?.length?<p>Unassigned</p>:<ul>{p.players.map(x=><li key={x.id}>{x.first_name} {x.last_name}</li>)}</ul>}</article>)}{!pods.length&&<p>No racks built yet.</p>}</div></section></div>
  </>}
  <style jsx global>{`
   .tv-room{min-height:100dvh;width:100%;background:#f3f5f8;color:#10233f;padding:clamp(10px,1.2vw,22px);font-family:Arial,sans-serif;box-sizing:border-box;overflow:auto}.tv-room:fullscreen{height:100%;overflow:auto}.tv-room *{box-sizing:border-box}.tv-header{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;background:#10233f;color:white;padding:12px 18px;border-bottom:3px solid #eab83e;border-radius:7px}.tv-header h1{font-size:clamp(20px,1.8vw,30px);margin:4px 0}.tv-header small,.tv-strip small{font-size:12px;font-weight:800;letter-spacing:1px;color:#eab83e}.tv-meta{font-size:14px;color:#dbe5f0;text-align:right}.tv-meta span{font-size:12px}.tv-links{display:flex;gap:6px;flex-wrap:wrap}.tv-links a,.tv-links button{font:inherit;font-size:12px;font-weight:700;background:#fff;color:#10233f;border:0;border-radius:5px;padding:7px 10px;text-decoration:none;cursor:pointer}.tv-strip{display:grid;grid-template-columns:minmax(0,1fr);gap:8px;margin:10px 0}.tv-timer{display:flex;flex-direction:column;align-items:center;justify-content:center;background:#10233f;color:white;padding:10px 16px 14px;border-radius:7px;width:100%;border-bottom:4px solid #eab83e}.tv-timer strong{font-size:clamp(72px,min(18vw,25vh),320px);line-height:.95;font-variant-numeric:tabular-nums;font-weight:900;letter-spacing:.035em}.tv-timer span{color:#eab83e;font-size:14px;font-weight:800}.tv-ended{background:#8c2a25}.tv-summary,.tv-workout,.tv-board{background:white;border:1px solid #dbe1e9;border-radius:7px;padding:12px;min-width:0}.tv-summary{display:flex;align-items:center;gap:12px 20px;flex-wrap:wrap;padding:8px 12px}.tv-summary small{color:#536278}.tv-summary h2{font-size:clamp(16px,1.5vw,24px);margin:0}.tv-counts{display:flex;gap:18px;margin:0 0 0 auto;font-size:14px;flex-wrap:wrap}.tv-counts b{font-size:20px}.tv-main{display:grid;grid-template-columns:minmax(230px,1fr) minmax(0,2fr);gap:10px;align-items:start}.tv-main h2{font-size:clamp(16px,1.4vw,24px);margin:0 0 10px}.tv-ex{border-bottom:1px solid #e2e8f0;padding:8px 0;display:flex;flex-direction:column;gap:4px;font-size:clamp(13px,1.05vw,20px);overflow-wrap:anywhere}.tv-ex span{color:#536278;font-size:.9em}.tv-racks{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,175px),1fr));gap:8px}.tv-racks article{border:1px solid #dbe1e9;border-radius:6px;background:#f8fafc;min-width:0;overflow:hidden}.tv-racks article header{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:4px;padding:7px 9px;background:#10233f;color:white}.tv-racks article strong{font-size:clamp(15px,1.25vw,23px)}.tv-racks article small{color:#eab83e;font-size:12px}.tv-racks ul{list-style:none;margin:0;padding:4px 9px}.tv-racks li{padding:5px 0;border-bottom:1px solid #e2e8f0;font-size:clamp(13px,1.15vw,21px);font-weight:600;overflow-wrap:anywhere}.tv-racks li:last-child{border:0}.tv-racks p{padding:0 9px;color:#536278;font-size:13px}.tv-warning{color:#991b1b;font-weight:700}@media(max-width:700px){.tv-strip,.tv-main{grid-template-columns:1fr}.tv-meta{text-align:left}}
  `}</style>
 </main>
}

