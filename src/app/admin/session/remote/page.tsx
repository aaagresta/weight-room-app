'use client'
import React,{useEffect,useMemo,useRef,useState} from 'react'
import Link from 'next/link'
import {supabase} from '@/lib/supabase'
import {useLiveTraining} from '@/lib/live-training-sync'
import {activeTrainingSession,blocksOf,buildTimeline,project,roomControlClock,completeTrainingSession,trainingRoomLifecycleKey,effectivePhase,announcementLabel,PHASE_LABEL,planLateArrival,addLateAthlete,type RoomControl,type SessionData,type Athlete} from '@/lib/live-training'
import {fetchTrainingMaxes} from '@/lib/training-maxes'
import {CircularTimer} from '../components/room-display'
import './remote.css'

function Icon({name}:{name:'play'|'pause'|'next'|'previous'|'arrow'|'phone'|'reset'|'person'}){
 const paths={play:<path d="M8 5l12 7-12 7z" fill="currentColor" stroke="none"/>,pause:<><path d="M8 5v14M16 5v14" strokeWidth="4"/></>,next:<><path d="m9 5 7 7-7 7M19 5v14"/></>,previous:<><path d="m15 5-7 7 7 7M5 5v14"/></>,arrow:<path d="M6 12h12m-6-6 6 6-6 6"/>,phone:<><rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18h2"/></>,reset:<><path d="M4 11a8 8 0 1 1 2 6M4 4v7h7"/></>,person:<><circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M19 8v8m-4-4h8"/></>}
 return <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}

export default function CoachRemote(){
 const sync=useLiveTraining(),session=activeTrainingSession(sync.row?.payload)
 const steps=useMemo(()=>session?buildTimeline(session):[],[session])
 const blocks=useMemo(()=>session?blocksOf(session.workout):[],[session])
 const view=session?project(steps,session.clock,sync.now):null
 const step=view?.step,block=step?blocks[step.block]:undefined,phase=step?effectivePhase(step):null
 const done=phase==='done',running=!!view?.running
 const key=trainingRoomLifecycleKey(sync.row?.payload)
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[failure,setFailure]=useState('')
 const lock=useRef(false)
 const [blockChoice,setBlockChoice]=useState(''),[lateOpen,setLateOpen]=useState(false)
 const [roster,setRoster]=useState<Athlete[]>([]),[rosterLoading,setRosterLoading]=useState(false),[rosterError,setRosterError]=useState('')
 const [athleteId,setAthleteId]=useState(''),[groupId,setGroupId]=useState('')
 const disabled=sync.loading||sync.stale||sync.saving||busy||!session||!view
 const canTime=!!step?.durationMs
 const candidates=useMemo(()=>{
  const assigned=new Set(session?.groups.flatMap(g=>g.players.map(a=>a.id))||[])
  return roster.filter(a=>!assigned.has(a.id))
 },[roster,session])
 const plan=session&&view&&groupId?planLateArrival(session,view,groupId):null
 const planBlock=plan?blocks[plan.position.block]:undefined
 const next=steps[(view?.index??-1)+1]
 const nextPhase=next?effectivePhase(next):null
 const nextLabel=next?.phase==='announce'?announcementLabel(next):nextPhase?PHASE_LABEL[nextPhase]:null
 const exercises=step?.stations.filter(s=>s!==null).map(s=>s.exercise.name)||[]
 const status=sync.loading?'Connecting':sync.stale?'Connection delayed':!session?'No active session':done?'Workout complete':phase==='hold'?'Waiting for coach':running?'Running':'Paused'
 useEffect(()=>{setBlockChoice('');setLateOpen(false);setAthleteId('');setGroupId('');setFailure('');setNotice('')},[key])
 useEffect(()=>{
  if(!lateOpen)return
  let active=true;setRosterLoading(true);setRosterError('')
  async function load(){
   try{
    const {data,error}=await supabase.from('athletes').select('id,first_name,last_name,team_level').order('last_name').order('first_name')
    if(error)throw new Error(error.message)
    if(active)setRoster((data||[]) as Athlete[])
   }catch(e){if(active)setRosterError(e instanceof Error?e.message:String(e))}
   finally{if(active)setRosterLoading(false)}
  }
  void load();return()=>{active=false}
 },[lateOpen])
 async function save(payload:SessionData,message=''){
  if(lock.current||disabled)return
  if(!sync.isFresh()){setFailure('Connection delayed. Reconnecting before changes can be made.');void sync.refresh();return}
  lock.current=true;setBusy(true);setFailure('');setNotice('')
  try{await sync.save(payload,sync.row?.revision??null);setNotice(message)}
  catch(e){setFailure(e instanceof Error?e.message:String(e))}
  finally{lock.current=false;setBusy(false)}
 }
 function control(action:RoomControl,blockIndex?:number){
  if(disabled||!session||!view||lock.current)return
  if(!sync.isFresh()){setFailure('Connection delayed. Reconnecting before changes can be made.');void sync.refresh();return}
  const now=sync.serverNow(),current=project(steps,session.clock,now)
  if(!current)return
  if(current.index!==view.index&&action!=='pause'){setFailure('The timer advanced. Check the current phase and tap again.');return}
  const clock=roomControlClock(steps,current,now,action,blockIndex)
  if(clock)void save({...session,clock})
 }
 function jump(){
  if(disabled||blockChoice===''||!session||!view)return
  const index=Number(blockChoice),target=blocks[index]
  if(!target)return
  if(window.confirm('Go to '+target.name+'? The workout will pause at the first rotation of this block.')){
   control('block',index);setBlockChoice('')
  }
 }
 function advance(){
  if(disabled||!session||!view)return
  const target=blocks[view.step.block+1]
  if(window.confirm(target?'Advance to '+target.name+'? Any remaining sets in this block will be skipped and the timer will pause.':'Finish the scheduled workout? Any remaining sets will be skipped.'))control('advanceBlock')
 }
 function complete(){
  if(disabled||!session||!view)return
  if(!window.confirm(done?'Complete session and clear the TV for the next workout?':'End this workout now? Remaining sets will not run. The TV will return to its waiting screen.'))return
  void save(completeTrainingSession(session,sync.serverNow()),'Session completed.')
 }
 async function addAthlete(){
  if(disabled||lock.current||running||!session||!view||!plan)return
  const athlete=candidates.find(a=>a.id===athleteId),group=session.groups.find(g=>g.id===groupId)
  if(!athlete||!group)return
  lock.current=true;setBusy(true);setFailure('');setNotice('')
  try{
   const maxes=await fetchTrainingMaxes([athlete.id])
   const payload=addLateAthlete(session,view,group.id,athlete,maxes)
   if(!sync.isFresh())throw new Error('Connection delayed. Wait for the remote to reconnect, then try again.')
   await sync.save(payload,sync.row?.revision??null)
   setAthleteId('');setLateOpen(false)
   setNotice(athlete.first_name+' '+athlete.last_name+' added to '+group.name+'. '+(plan.immediate?'Joins this round.':'Joins at the next scheduled round.')+' Timer is paused.')
  }catch(e){setFailure(e instanceof Error?e.message:String(e))}
  finally{lock.current=false;setBusy(false)}
 }
 return <main className="es-remote">
  <header className="remote-top">
   <div className="remote-brand"><img src="/logo.png" alt=""/><div><strong>EAGLE STRENGTH</strong><h1>Coach Remote</h1></div></div>
   <Link className="remote-exit" href="/admin/session" aria-label="Open full coach console">Full console <span>↗</span></Link>
  </header>
  <div className="remote-body">
   <div className="remote-statusline"><span className={'remote-status '+(sync.stale?'offline':running?'running':'')}><i/>{status}{sync.scope==='preview'?' · Preview':''}</span><span>{busy||sync.saving?'Updating…':sync.stale?'Controls locked':'Synced to TV'}</span></div>
   {(sync.error||failure||notice)&&<div className={'remote-notice '+(sync.error||failure?'error':'')} role="status"><span>{sync.error?'Sync error: '+sync.error:failure||notice}</span>{(sync.error||failure)&&<button className="remote-retry" onClick={()=>{setFailure('');void sync.refresh()}}>Retry</button>}</div>}
   {sync.loading?<section className="remote-card remote-empty"><h2>Connecting to the weight room…</h2><p>Finding your shared live session.</p></section>:!session||!view||!step||!block?<section className="remote-card remote-empty">
    <div className="remote-empty-icon"><Icon name="phone"/></div><h2>{sync.stale?'Waiting for connection':'Ready for training'}</h2><p>{sync.stale?'Reconnect to see the active workout.':'Prepare a workout and groups in the full console. The remote will connect automatically.'}</p>
    <Link className="remote-btn remote-primary" href="/admin/session">Open session setup <Icon name="arrow"/></Link>{sync.stale&&<button className="remote-btn" onClick={()=>void sync.refresh()}>Retry connection</button>}
   </section>:<>
    <section className="remote-card remote-workout" aria-label="Current workout">
     <div className="remote-workout-head"><div><span className="remote-eyebrow">{session.workout.title}</span><h2>{String.fromCharCode(65+step.block)} · {block.name}</h2></div><span className="remote-block-count">{step.block+1} / {blocks.length}</span></div>
     <p className="remote-exercises">{exercises.join(' · ')||'Rest / spotter'}</p>
     <div className="remote-progress"><span>{block.superset?'Round':'Set'} <b>{step.round+1}/{step.rounds}</b></span><span>Rotation <b>{Math.min(step.rotations,step.rotation+(phase==='rotate'?2:1))}/{step.rotations}</b></span><span><b>{session.groups.length}</b> groups</span></div>
    </section>
    <section className="remote-card remote-timer" aria-label="Timer controls">
     <div className="remote-timer-head"><span>Master timer</span><span className="remote-phase">{step.phase==='announce'?'UP NEXT':PHASE_LABEL[step.phase]}</span></div>
     <div className="remote-dial"><CircularTimer state={view} stale={sync.stale}/></div>
     <div className="remote-up-next">{sync.stale?'Wait for the connection to recover':step.phase==='announce'?announcementLabel(step):phase==='hold'?'Select the next block to continue':done?'All scheduled sets are complete':nextLabel?'UP NEXT · '+nextLabel:'Workout complete'}</div>
     <div className="remote-primary-row">
      {running?<button className="remote-btn remote-pause" disabled={disabled} onClick={()=>control('pause')}><Icon name="pause"/> Pause</button>:<button className="remote-btn remote-primary" disabled={disabled||!canTime} onClick={()=>control('start')}><Icon name="play"/> {view.remainingMs<view.totalMs?'Resume':'Start'}</button>}
      <button className="remote-btn remote-next" disabled={disabled||step.phase==='done'} onClick={()=>control('next')}><Icon name="next"/> {step.phase==='announce'?'Skip cue':'Next phase'}</button>
     </div>
     <div className="remote-adjust">
      <button className="remote-btn" disabled={disabled||!canTime} onClick={()=>control('minus')} aria-label="Remove five seconds">− 5 sec</button>
      <button className="remote-btn" disabled={disabled||!canTime} onClick={()=>control('plus')} aria-label="Add five seconds">+ 5 sec</button>
      <button className="remote-btn" disabled={disabled||view.index===0} onClick={()=>control('previous')}><Icon name="previous"/> Back</button>
     </div>
    </section>
    {phase==='hold'&&<button className="remote-btn remote-primary remote-wide" disabled={disabled} onClick={advance}>Advance to next block <Icon name="arrow"/></button>}
    <section className="remote-card remote-section">
     <details>
      <summary><span>Block controls</span><span className="remote-summary-hint">Jump / advance</span></summary>
      <div className="remote-detail">
       <label>Go to block<select value={blockChoice} disabled={disabled} onChange={e=>setBlockChoice(e.target.value)}><option value="">Choose block</option>{blocks.map((b,i)=><option key={b.id+i} value={String(i)}>{String.fromCharCode(65+i)} · {b.name}</option>)}</select></label>
       <button className="remote-btn remote-wide" disabled={disabled||blockChoice===''} onClick={jump}>Go to selected block <Icon name="arrow"/></button>
       <button className="remote-btn remote-wide" disabled={disabled||done} onClick={advance}>{step.block+1===blocks.length?'Finish scheduled blocks':'Advance to next block'} <Icon name="next"/></button>
       <button className="remote-btn remote-wide" disabled={disabled||!canTime} onClick={()=>{if(window.confirm('Reset this phase timer and pause the workout?'))control('stop')}}><Icon name="reset"/> Reset phase</button>
      </div>
     </details>
    </section>
    {!done&&<section className="remote-card remote-section">
     <details open={lateOpen} onToggle={e=>setLateOpen(e.currentTarget.open)}>
      <summary><span><Icon name="person"/> Add late athlete</span></summary>
      <div className="remote-detail">
       <p className="remote-muted">Add an arrived player without restarting. Pause before saving.</p>
       <label>Athlete<select value={athleteId} disabled={disabled||rosterLoading||!!rosterError} onChange={e=>setAthleteId(e.target.value)}><option value="">{rosterLoading?'Loading roster…':'Choose athlete'}</option>{candidates.map(a=><option key={a.id} value={a.id}>{a.last_name}, {a.first_name}{a.team_level?' · '+a.team_level:''}</option>)}</select></label>
       <label>Training group<select value={groupId} disabled={disabled} onChange={e=>setGroupId(e.target.value)}><option value="">Choose group</option>{session.groups.map(g=><option key={g.id} value={g.id}>{g.name} · {g.players.length} athletes</option>)}</select></label>
       {rosterError&&<p className="remote-muted" role="alert">Roster unavailable. Close and reopen to retry.</p>}
       {!rosterError&&!rosterLoading&&!candidates.length&&<p className="remote-muted">All roster athletes are assigned.</p>}
       {groupId&&<p className="remote-muted">{plan?.immediate?'Joins the current round.':plan&&planBlock?'Joins '+planBlock.name+' · '+(planBlock.superset?'round ':'set ')+(plan.position.round+1)+'.':'No safe rotation remains in this group. Choose another.'}</p>}
       {running?<button className="remote-btn remote-pause remote-wide" disabled={disabled} onClick={()=>control('pause')}><Icon name="pause"/> Pause to add</button>:<button className="remote-btn remote-primary remote-wide" disabled={disabled||rosterLoading||!!rosterError||!candidates.some(a=>a.id===athleteId)||!plan} onClick={()=>void addAthlete()}>Add athlete</button>}
      </div>
     </details>
    </section>}
    <button className={'remote-btn remote-complete remote-wide '+(done?'remote-complete-ready':'')} disabled={disabled} onClick={complete}>{done?'Complete session':'End session'}</button>
   </>}
   <footer className="remote-footer">Changes sync to the coach console and Live TV.</footer>
  </div>
 </main>
}
