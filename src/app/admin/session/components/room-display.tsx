'use client'
import React from 'react'
import {blocksOf,stationFor,targetLoad,prescription,clockText,PHASE_LABEL, type SessionData, type Projection, type Step} from '@/lib/live-training'
import '../live-training.css'

export function CircularTimer({state,stale=false}:{state:Projection|null;stale?:boolean}){
  const phase=state?.step.phase
  const color=stale?'#a5b9d5':phase==='work'?'#56dc9a':phase==='rest'?'#ff8582':phase==='done'?'#56dc9a':phase==='hold'?'#a5b9d5':'#f5cf49'
  const ratio=state&&state.totalMs>0?Math.min(100,Math.max(0,state.remainingMs/state.totalMs*100)):0
  const label=stale?'SYNC DELAYED':!phase?'READY':PHASE_LABEL[phase]
  return <div className="es-circle" role="img" aria-label={label+', '+(state?clockText(state.remainingMs):'00:00')} style={{'--phase':color,'--pct':ratio+'%'} as React.CSSProperties}><div className="es-circle-center"><strong>{stale?'—:—':state?clockText(state.remainingMs):'00:00'}</strong><span>{label}</span>{state&&!state.running&&phase!=='hold'&&phase!=='done'&&!stale&&<small>PAUSED</small>}</div></div>
}

function upcomingStep(steps:Step[],state:Projection){return steps[state.index+1]}
function nextLabel(steps:Step[],state:Projection){
  const next=upcomingStep(steps,state)
  if(state.step.phase==='hold')return 'Coach selects next block'
  if(!next||next.phase==='done')return 'Finish workout'
  if(next.phase==='rotate')return 'Rotate training stations'
  if(next.phase==='rest')return 'Rest before next round'
  if(next.phase==='hold')return 'Await coach direction'
  if(next.phase==='block')return 'Transition to next block'
  if(next.phase==='exercise')return 'Transition to next exercise'
  return next.block!==state.step.block?'Next block':next.round!==state.step.round?'Round '+(next.round+1):'Rotation '+(next.rotation+1)
}
export function RoomDisplay({session,state,steps,stale,scope}:{session:SessionData;state:Projection;steps:Step[];stale:boolean;scope:string|null}){
  const blocks=blocksOf(session.workout),step=state.step,block=blocks[step.block]
  const highlighted=!stale&&state.running&&(step.phase==='work'||step.phase==='rotate')
  const showPreview=!stale&&(step.phase==='work'||step.phase==='rotate')
  const assignments=step.stations.filter(s=>s!==null)
  const activeSlotCount=assignments.length
  const rotation=step.rotation+(step.phase==='rotate'?1:0)
  const otherExercises=block.superset?[]:block.exercises.filter(ex=>ex.index!==assignments[0]?.exercise.index)
  return <div className="es-tv-main">
    <div className="es-tv-top">
      <section className="es-tv-panel es-tv-workout"><h2>Daily workout</h2><div className="es-tv-blocklist">{blocks.map((b,i)=><div key={i} className={'es-tv-block '+(i===step.block?'current':'')}><strong>{String.fromCharCode(65+i)} · {b.name}</strong><span>{b.exercises.map(x=>x.name).join(' · ')}</span></div>)}</div></section>
      <section className="es-tv-panel es-tv-current">
        <div className="es-kicker">Current block</div>
        <div className="es-tv-current-title"><h2>{String.fromCharCode(65+step.block)} · {block.name}</h2><span className="es-format">{block.superset?'Superset':'Standard'}</span></div>
        <div className="es-tv-round">{block.superset?'Round':'Set'} {step.round+1} of {step.rounds}{!block.superset?' · Exercise '+(step.exercise+1)+' of '+block.exercises.length:''}</div>
        <div>{assignments.map((station)=><div key={station.exercise.index} className="es-prescription"><b>{String.fromCharCode(65+step.block)}{block.exercises.findIndex(ex=>ex.index===station.exercise.index)+1}</b><strong>{station.exercise.name}</strong><span>{prescription(station)}</span></div>)}</div>
        {otherExercises.length>0&&<div className="es-block-other"><small>Also in this block</small> {otherExercises.map(ex=>ex.name).join(' · ')}</div>}
        {step.rotations>activeSlotCount&&<div className="es-prescription rest"><b>↻</b><strong>Rest / Spotter</strong><span>{step.rotations-activeSlotCount} {step.rotations-activeSlotCount===1?'position':'positions'}</span></div>}
      </section>
      <section className="es-tv-panel es-tv-timer"><div className="es-kicker">Master timer</div><CircularTimer state={state} stale={stale}/><strong>Rotation {rotation+1} / {step.rotations}</strong></section>
    </div>
    <div className="es-tv-group-heading"><h2>Training groups</h2><span>{stale?'SYNC DELAYED — WAIT FOR COACH':step.phase==='rotate'?'NEXT STATION ASSIGNMENTS':step.phase==='work'&&state.running?'GOLD OUTLINE = WORKING STATION':step.phase==='work'?'PAUSED — ASSIGNMENTS SHOWN':PHASE_LABEL[step.phase]}</span></div>
    <div className="es-tv-groups" style={{'--group-count':Math.min(6,Math.max(1,session.groups.length))} as React.CSSProperties}>
      {session.groups.map((g)=><section key={g.id} className="es-tv-group"><header><strong>{g.name}</strong><span>{g.players.length} athletes</span></header><div className="es-tv-athletes">
        {Array.from({length:step.rotations},(_,i)=>{
          const athlete=g.players[i]
          if(!athlete)return <div className="es-tv-athlete vacant" key={'vacant'+i}><div><strong>Open position</strong><span>No athlete</span></div><b>—</b></div>
          const station=showPreview?stationFor(step,block,i,true):null
          const load=station?targetLoad(session,athlete,station):null
          const rest=stale?'Wait for coach':step.phase==='done'?'Complete':step.phase==='hold'?'Await coach':step.phase==='rest'?'Group rest':step.phase==='exercise'||step.phase==='block'?'Transition':'Rest / Spotter'
          return <div key={athlete.id} className={'es-tv-athlete '+(station?(highlighted?'active':'assigned'):'rest')}><div><strong>{athlete.first_name} {athlete.last_name}</strong><span>{station?.exercise.name||rest}</span></div><b className={load?.weight===null?'es-load-text':''}>{load?load.weight!==null?<>{load.weight}<small> LB</small></>:load.text:'—'}</b></div>
        })}
      </div></section>)}
    </div>
    <footer className="es-tv-footer"><span><b>UP NEXT</b> {stale?'Wait for coach':nextLabel(steps,state)}</span><span>{scope==='preview'?'PREVIEW · ':''}{session.groups.length} GROUPS · {session.groups.reduce((n,g)=>n+g.players.length,0)} ATHLETES</span></footer>
  </div>
}
