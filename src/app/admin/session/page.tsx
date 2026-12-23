'use client'
import React,{useEffect,useMemo,useRef,useState} from 'react'
import Link from 'next/link'
import {supabase} from '@/lib/supabase'
import {useLiveTraining} from '@/lib/live-training-sync'
import {blocksOf,buildTimeline,initialClock,project,clockAt,firstStep,stationFor,targetLoad,loadKey,seconds,PHASE_LABEL,DEFAULT_TIMING,DEFAULT_ANNOUNCEMENT_SECONDS,announcementSeconds,announcementLabel,effectivePhase,remapPhase,isWeight,populatedGroups,resizeTrainingGroups,activeTrainingSession,trainingRoomLifecycleKey,completeTrainingSession,retainSelectedGroups,groupAssignmentsMatch,freshTrainingGroups,roomRosterTeam,planLateArrival,addLateAthlete,athleteJoinedForStep,type Workout,type Athlete,type TrainingGroup,type Timing,type SessionData,type Clock} from '@/lib/live-training'
import {CircularTimer} from './components/room-display'
import {defaultPlateConfig,plateBreakdown,validPlateConfig,type PlateConfig} from '@/lib/plate-calculator'
import {PlateBreakdown} from './components/plate-breakdown'
import {PlateSettings} from './components/plate-settings'
import {assignBalanced,assignByPlates,buildGroupingProfiles,plateGroupingStations,type SmartGrouping} from '@/lib/smart-groups'
import {fetchTrainingMaxes} from '@/lib/training-maxes'
import {DraftAthleteTargets,SmartGroupDetails} from './components/smart-grouping'
import './live-training.css'

const timingLabels:Record<keyof Timing,string>={work:'Work interval',rotate:'Rotate stations',rest:'Between rounds',exercise:'Between exercises',block:'Between blocks'}
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
const groupList=(count:number):TrainingGroup[]=>resizeTrainingGroups([],count,()=>crypto.randomUUID())
export default function LiveTrainingConsole(){
 const sync=useLiveTraining(),lastRoom=sync.row?.payload,session=activeTrainingSession(lastRoom)
 const [roster,setRoster]=useState<Athlete[]>([]),[workouts,setWorkouts]=useState<Workout[]>([]),[date,setDate]=useState(today),[team,setTeam]=useState('All'),[workoutId,setWorkoutId]=useState('')
 const [count,setCount]=useState(4),[groups,setGroups]=useState<TrainingGroup[]>([]),[participantIds,setParticipantIds]=useState<string[]>([]),[search,setSearch]=useState('')
 const [defaults,setDefaults]=useState<Timing>({...DEFAULT_TIMING}),[blockTiming,setBlockTiming]=useState<Record<string,Timing>>({}),[autoBlocks,setAutoBlocks]=useState(false),[overrideId,setOverrideId]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false)
 const [assignmentMethod,setAssignmentMethod]=useState<'plates'|'balanced'>('plates')
 const [assigning,setAssigning]=useState(false),[smartResult,setSmartResult]=useState<{key:string;plan:SmartGrouping}|null>(null)
 const groupingLock=useRef(false),assignmentContextRef=useRef('')
 const [announceDelay,setAnnounceDelay]=useState(DEFAULT_ANNOUNCEMENT_SECONDS)
 const [plateConfig,setPlateConfig]=useState<PlateConfig>(defaultPlateConfig)
 const [rosterLoading,setRosterLoading]=useState(true),[workoutLoading,setWorkoutLoading]=useState(true)
 const [lateAthleteId,setLateAthleteId]=useState(''),[lateGroupId,setLateGroupId]=useState('')
 const [editingSetup,setEditingSetup]=useState(false),[manualGrouping,setManualGrouping]=useState(false)
 const hydrated=useRef<string|null>(null),lock=useRef(false)
 const roomKey=trainingRoomLifecycleKey(lastRoom)
 const showSetup=!session||editingSetup
 const row=sync.row
 const steps=useMemo(()=>session?buildTimeline(session):[],[session])
 const state=session?project(steps,session.clock,sync.now):null
 const blocks=useMemo(()=>session?blocksOf(session.workout):[],[session])
 const matchesSelection=(w:Workout)=>w.id===workoutId&&w.workout_date===date&&(team==='All'||w.team_level===team)
 const selected=!showSetup&&session?session.workout:workouts.find(matchesSelection)||(session&&matchesSelection(session.workout)?session.workout:undefined)
 const draftBlocks=selected?blocksOf(selected):[]
 const overrideBlock=draftBlocks.find(b=>b.id===overrideId)||draftBlocks[0]
 const timing=overrideBlock&&blockTiming[overrideBlock.id]?blockTiming[overrideBlock.id]:defaults
 const teamOptions=Array.from(new Set([...(roster.map(a=>a.team_level).filter((v):v is string=>!!v)),...(team==='All'?[]:[team])])).sort()
 const filtered=roster.filter(a=>team==='All'||a.team_level===team)
 const assigned=new Set(groups.flatMap(g=>g.players.map(p=>p.id)))
 const visibleRoster=filtered.filter(p=>(p.first_name+' '+p.last_name).toLowerCase().includes(search.trim().toLowerCase()))
 const selectedParticipants=filtered.filter(p=>participantIds.includes(p.id))
 const unassigned=selectedParticipants.filter(p=>!assigned.has(p.id))
 const groupsReady=groupAssignmentsMatch(groups,selectedParticipants.map(p=>p.id))
 const disabled=sync.stale||sync.loading||sync.saving||busy
 const plateSettingsMatch=!!session&&!!selected&&selected.id===session.workout.id&&JSON.stringify((selected.workout_data?.exercises||[]).map(e=>[e.name,e.mode]))===JSON.stringify((session.workout.workout_data?.exercises||[]).map(e=>[e.name,e.mode]))
 const platesChanged=JSON.stringify(plateConfig)!==JSON.stringify(session?.plateConfig??defaultPlateConfig())
 const prepareDisabled=assigning||!validPlateConfig(plateConfig)||disabled||workoutLoading||rosterLoading||!!state?.running||!selected||!draftBlocks.length||!groupsReady
 const groupBusy=sync.saving||busy||assigning
 const groupingStations=useMemo(()=>plateGroupingStations(selected,plateConfig),[selected,plateConfig])
 const basisKey=JSON.stringify([selected?.id,selected?.workout_data,plateConfig])
 const assignmentContext=JSON.stringify([basisKey,count,selectedParticipants.map(p=>p.id),groups.map(g=>[g.id,g.players.map(p=>p.id)])])
 useEffect(()=>{assignmentContextRef.current=assignmentContext},[assignmentContext])
 const smartPlan=smartResult?.key===basisKey?smartResult.plan:null
 const plateGroupCount=new Set(groupingStations.map(s=>s.exercise.index)).size
 const canSmartAssign=!!selected&&groupingStations.length>0&&validPlateConfig(plateConfig)&&!workoutLoading
 const effectiveMethod=selected&&!groupingStations.length?'balanced':assignmentMethod
 const nextStep=!selected?'Choose a saved workout.':!draftBlocks.length?'The selected workout has no prescribed sets.':!selectedParticipants.length?'Select the athletes who are here.':!groupsReady?'Create groups and assign every selected athlete.':!validPlateConfig(plateConfig)?'Check the plate calculator settings.':state?.running?'Pause the current room before replacing it.':'Ready to prepare the room.'
 const liveRosterIds=new Set(session?.groups.flatMap(g=>g.players.map(p=>p.id))||[])
 const lateCandidates=roster.filter(p=>!liveRosterIds.has(p.id))
 const latePlan=session&&state&&lateGroupId?planLateArrival(session,state,lateGroupId):null
 const lateBlock=latePlan?blocks[latePlan.position.block]:null
 const latePlanText=latePlan?.immediate?'Joins the current round at the available position.':latePlan&&lateBlock?'Joins '+lateBlock.name+' · '+(lateBlock.superset?'Round ':'Set ')+(latePlan.position.round+1)+(!lateBlock.superset?' · '+(lateBlock.exercises[latePlan.position.exercise]?.name||''):'')+'. Existing rotations stay unchanged.':'No safe rotation remains in this group. Try another group.'
 const sessionStatus=sync.loading?'Connecting':sync.stale?'Sync delayed':!state?'Ready for setup':state.step.phase==='done'?'Workout finished':state.step.phase==='hold'?'Waiting for coach':state.running?'Running':'Ready / paused'

 function restoreRoomDraft(room:SessionData){
  setDate(room.workout.workout_date);setTeam(roomRosterTeam(room));setWorkoutId(room.workout.id)
  setGroups(room.groups);setCount(room.groups.length);setParticipantIds(room.groups.flatMap(g=>g.players.map(p=>p.id)))
  setDefaults(room.defaults);setBlockTiming(room.blockTiming);setAutoBlocks(room.autoBlocks);setAnnounceDelay(room.announcementSeconds??DEFAULT_ANNOUNCEMENT_SECONDS)
  setOverrideId(blocksOf(room.workout)[0]?.id||'');setSearch('');setPlateConfig(room.plateConfig??defaultPlateConfig());setSmartResult(null);setManualGrouping(false)
 }
 function resetSetup(room:SessionData|undefined){
  const fresh=freshTrainingGroups(room,()=>crypto.randomUUID())
  setDate(today());setTeam(roomRosterTeam(room));setWorkoutId('')
  setGroups(fresh.groups);setCount(fresh.count);setParticipantIds(fresh.participantIds);setSmartResult(null);setBlockTiming({});setOverrideId('');setSearch('')
  setDefaults(room?.defaults||{...DEFAULT_TIMING});setAutoBlocks(room?.autoBlocks??false)
  setAnnounceDelay(room?.announcementSeconds??DEFAULT_ANNOUNCEMENT_SECONDS)
  setPlateConfig({...(room?.plateConfig??defaultPlateConfig()),exercises:{}})
  setEditingSetup(false);setManualGrouping(false)
 }
 useEffect(()=>{
  if(sync.loading||sync.stale||hydrated.current===roomKey)return
  hydrated.current=roomKey
  setLateAthleteId('');setLateGroupId('')
  setEditingSetup(false)
  if(session)restoreRoomDraft(session)
  else resetSetup(lastRoom)
 },[roomKey,sync.loading,sync.stale,session,lastRoom])
 function editSetup(){
  if(!session||disabled||state?.running)return
  restoreRoomDraft(session);setEditingSetup(true);setMessage('')
 }
 function cancelSetup(){
  if(!session||disabled)return
  restoreRoomDraft(session);setEditingSetup(false);setMessage('')
 }
 function setSelection(ids:string[]){
  const next=[...new Set(ids)]
  setParticipantIds(next)
  setGroups(prev=>retainSelectedGroups(prev,next))
  setSmartResult(null);setMessage('');if(!next.length)setManualGrouping(false)
 }
 async function completeSession(){
  if(!session||!state||disabled||groupingLock.current)return
  const prompt=state.step.phase==='done'
   ?'Complete this live session and clear the room for the next workout?'
   :'End this live session now? The timer will stop and the TV will return to the waiting screen. Any remaining sets in this session will not run.'
  if(!window.confirm(prompt+' Saved workouts, attendance and athlete records will not be deleted.'))return
  if(await commit(completeTrainingSession(session,sync.now))){
   setEditingSetup(false);setMessage('Session completed. Select the athletes for your next live workout.')
  }
 }
 async function loadRoster(){
  setRosterLoading(true)
  const {data,error}=await supabase.from('athletes').select('id,first_name,last_name,team_level').order('last_name').order('first_name')
  if(error)setMessage('Error loading athletes: '+error.message)
  else setRoster((data||[]) as Athlete[])
  setRosterLoading(false)
 }
 useEffect(()=>{void loadRoster()},[])
 useEffect(()=>{
  let active=true;setWorkoutLoading(true)
  async function load(){
   let q=supabase.from('daily_workouts').select('id,workout_date,team_level,title,workout_data').eq('workout_date',date).order('created_at',{ascending:false})
   if(team!=='All')q=q.eq('team_level',team)
   const {data,error}=await q
   if(!active)return
   if(error)setMessage('Error loading workouts: '+error.message)
   else setWorkouts((data||[]) as Workout[])
   setWorkoutLoading(false)
  }
  void load();return()=>{active=false}
 },[date,team])
 function changeTeam(value:string){
  if(participantIds.length&&!window.confirm('Change team and clear the selected athletes and draft groups?'))return
  setTeam(value);switchWorkout('');setGroups(groupList(count));setParticipantIds([]);setSearch('');setOverrideId('');setBlockTiming({});setManualGrouping(false)
 }
 function switchWorkout(id:string){if(id!==workoutId){setPlateConfig(prev=>({...prev,exercises:{}}));setSmartResult(null)};setWorkoutId(id);setBlockTiming({});setOverrideId('')}
 function changeGroupCount(value:number){
  const removed=groups.slice(value).reduce((n,g)=>n+g.players.length,0)
  if(removed&&!window.confirm('Remove '+removed+' athlete assignments from the groups being removed? They will return to Unassigned.'))return
  setCount(value);setGroups(prev=>resizeTrainingGroups(prev,value,()=>crypto.randomUUID()))
  setSmartResult(null);if(removed)setMessage(removed+' athlete assignments returned to Unassigned.')
 }
 function rebuild(){
  if(groups.some(g=>g.players.length)&&!window.confirm('Clear all group assignments? Your selected athletes will stay selected.'))return
  setGroups(groupList(count));setSmartResult(null);setManualGrouping(false);setMessage('Groups cleared. Your selected athletes are still selected.')
 }
 async function autoAssign(){
  if(groupBusy||groupingLock.current)return
  if(!selectedParticipants.length){setMessage('Select at least one athlete.');return}
  if(effectiveMethod==='plates'&&!canSmartAssign){setMessage('Choose a workout with percentage-based barbell sets, or use balanced assignment.');return}
  if(groups.some(g=>g.players.length)&&!window.confirm('Replace these draft group assignments?'))return
  const templates=resizeTrainingGroups(groups,count,()=>crypto.randomUUID())
  if(effectiveMethod==='balanced'){
   setGroups(assignBalanced(selectedParticipants,templates));setSmartResult(null)
   setMessage('Balanced groups created. Review them, then prepare the session.');return
  }
  const context=assignmentContext,basis=basisKey
  groupingLock.current=true;setAssigning(true);setMessage('')
  try{
   const maxes=await fetchTrainingMaxes(selectedParticipants.map(a=>a.id))
   if(assignmentContextRef.current!==context){setMessage('The draft workout or equipment changed during calculation. Run smart assignment again.');return}
   const plan=assignByPlates(selectedParticipants,templates,groupingStations,plateConfig,maxes)
   const known=Object.values(plan.profiles).filter(p=>p.exact>0).length
   if(!plan.comparable&&selectedParticipants.length>1){
    setMessage('Not enough comparable exact barbell targets ('+known+' of '+selectedParticipants.length+' athletes have usable targets). Check recorded maxes and plate settings, or choose balanced assignment. Draft groups were not changed.');return
   }
   if(!known){setMessage('No exact barbell targets found. Check maxes and equipment, or use balanced assignment. Draft groups were not changed.');return}
   setGroups(plan.groups);setSmartResult({key:basis,plan})
   const review=Object.values(plan.profiles).filter(p=>p.missing>0||p.checks>0).length
   setMessage('Smart draft groups assigned from '+plateGroupCount+' barbell exercise'+(plateGroupCount===1?'':'s')+' and '+groupingStations.length+' prescribed sets. '+(review?review+' athlete'+(review===1?' needs':'s need')+' max/load review. ':'')+'Review the groups, then prepare the session.')
  }catch(e){setMessage('Error loading maxes for smart grouping: '+(e instanceof Error?e.message:String(e)))}
  finally{groupingLock.current=false;setAssigning(false)}
 }
 function move(id:string,gid:string){
  const player=selectedParticipants.find(p=>p.id===id)||groups.flatMap(g=>g.players).find(p=>p.id===id)
  if(!player||gid&&!selectedParticipants.some(p=>p.id===id))return
  setGroups(prev=>prev.map(g=>({...g,players:[...g.players.filter(p=>p.id!==id),...(g.id===gid?[player]:[])]})))
 }
 function reorder(gid:string,index:number,delta:number){
  setGroups(prev=>prev.map(g=>{if(g.id!==gid)return g;const list=[...g.players],next=index+delta;if(next<0||next>=list.length)return g;[list[index],list[next]]=[list[next],list[index]];return {...g,players:list}}))
 }
 function modifyTiming(key:keyof Timing,value:number){
  const n=seconds(value)
  if(overrideBlock&&blockTiming[overrideBlock.id])setBlockTiming(prev=>({...prev,[overrideBlock.id]:{...prev[overrideBlock.id],[key]:n}}))
  else setDefaults(prev=>({...prev,[key]:n}))
 }
 function setOverride(enabled:boolean){
  if(!overrideBlock)return
  setBlockTiming(prev=>{const next={...prev};if(enabled)next[overrideBlock.id]={...defaults};else delete next[overrideBlock.id];return next})
 }
 async function commit(payload:SessionData,revision=row?.revision??null){
  if(lock.current)return false
  lock.current=true;setBusy(true)
  try{await sync.save(payload,revision);setMessage('');return true}catch(e){setMessage('Error: '+(e instanceof Error?e.message:String(e)));return false}finally{lock.current=false;setBusy(false)}
 }
 async function prepare(){
  if(disabled||assigning||!showSetup)return
  if(!selected){setMessage('Select a saved workout first.');return}
  if(!validPlateConfig(plateConfig)){setMessage('Check your plate calculator equipment settings.');return}
  const cleanGroups=populatedGroups(groups)
  if(!groupAssignmentsMatch(cleanGroups,selectedParticipants.map(p=>p.id))){setMessage('Assign every selected athlete to exactly one group before preparing the room.');return}
  if(new Set(cleanGroups.flatMap(g=>g.players.map(p=>p.id))).size!==cleanGroups.reduce((n,g)=>n+g.players.length,0)){setMessage('An athlete is assigned more than once.');return}
  if(!blocksOf(selected).length){setMessage('The workout has no prescribed sets.');return}
  if(state?.running){setMessage('Pause the current session before replacing it.');return}
  if(session&&!window.confirm('Replace the current paused session and restart the selected workout at the beginning with these groups? Previously logged workouts will not change.'))return
  if(lock.current)return
  lock.current=true;setBusy(true)
  try{
   const ids=cleanGroups.flatMap(g=>g.players.map(a=>a.id))
   const maxes=await fetchTrainingMaxes(ids)
   const base:Omit<SessionData,'clock'>={version:1,sessionId:crypto.randomUUID(),rosterTeam:team,workout:selected,groups:cleanGroups,defaults,blockTiming,autoBlocks,announcementSeconds:announceDelay,plateConfig,maxes,loads:{}}
   const timeline=buildTimeline(base)
   if(!timeline.length)throw new Error('No valid workout steps.')
   await sync.save({...base,clock:initialClock(timeline)},row?.revision??null)
   setGroups(cleanGroups);setCount(cleanGroups.length);setParticipantIds(cleanGroups.flatMap(g=>g.players.map(a=>a.id)))
   // Refresh the visible estimates with the actual max snapshot saved to the
   // room, without modifying the coach-approved group membership or order.
   if(smartPlan){
    const profiles=buildGroupingProfiles(cleanGroups.flatMap(g=>g.players),smartPlan.stations,plateConfig,maxes)
    setSmartResult({key:basisKey,plan:{...smartPlan,groups:cleanGroups,profiles:Object.fromEntries(profiles.map(p=>[p.athlete.id,p]))}})
   }
   setEditingSetup(false)
   setMessage('Room prepared. Open TV View and press Start when ready.')
  }catch(e){setMessage('Error: '+(e instanceof Error?e.message:String(e)))}finally{lock.current=false;setBusy(false)}
 }
 async function action(action:string,blockIndex?:number){
  if(!session||!state||disabled)return
  const now=sync.now
  let clock:Clock=clockAt(state,now)
  let next=state.index
  if(action==='start'){if(!state.step.durationMs)return;clock=clockAt(state,now,true)}
  else if(action==='pause')clock=clockAt(state,now,false)
  else if(action==='stop')clock=initialClock(steps,state.index)
  else if(action==='plus'||action==='minus'){
   if(!state.step.durationMs)return
   const remainingMs=Math.max(1000,state.remainingMs+(action==='plus'?5000:-5000))
   clock={index:state.index,remainingMs,totalMs:Math.max(state.totalMs,remainingMs),startedAt:state.running?now:null}
  }else{
   if(action==='previous')next=Math.max(0,state.index-1)
   else if(action==='next')next=Math.min(steps.length-1,state.index+1)
   else if(action==='block')next=firstStep(steps,blockIndex??0)
   else if(action==='advanceBlock')next=state.step.block+1<blocks.length?firstStep(steps,state.step.block+1):steps.length-1
   if(next<0)return
   clock=initialClock(steps,next)
   // Coach-selected block and previous always pause, so the room is not moved by surprise.
   if(action==='next'&&state.running&&steps[next].durationMs)clock.startedAt=now
  }
  await commit({...session,clock})
 }
 async function addLatePlayer(){
  if(!session||!state||disabled||lock.current||state.running)return
  const athlete=lateCandidates.find(p=>p.id===lateAthleteId),group=session.groups.find(g=>g.id===lateGroupId)
  if(!athlete||!group){setMessage('Choose an available athlete and a training group.');return}
  const plan=planLateArrival(session,state,group.id)
  if(!plan){setMessage('No safe rotation remains for this group. Choose another group.');return}
  lock.current=true;setBusy(true)
  try{
   const maxes=await fetchTrainingMaxes([athlete.id])
   const next=addLateAthlete(session,state,group.id,athlete,maxes)
   await sync.save(next,row?.revision??null)
   setGroups(next.groups);setParticipantIds(next.groups.flatMap(g=>g.players.map(p=>p.id)))
   setLateAthleteId('')
   setMessage(athlete.first_name+' '+athlete.last_name+' added to '+group.name+'. '+(plan.immediate?'Joins the current round.':'Joins at the next scheduled round.')+' The timer is still paused.')
  }catch(e){setMessage('Error adding athlete: '+(e instanceof Error?e.message:String(e)))}finally{lock.current=false;setBusy(false)}
 }
 async function applyTiming(){
  if(!session||!state||disabled)return
  if(state.running){setMessage('Pause the room before applying timer changes.');return}
  const next={...session,defaults,blockTiming,autoBlocks,announcementSeconds:announceDelay}
  const newSteps=buildTimeline(next)
  const index=remapPhase(state.step,newSteps)
  const clock=initialClock(newSteps,index)
  if(await commit({...next,clock}))setMessage('Timer settings applied to the current room. The current phase is reset and paused.')
 }
 async function applyPlates(){
  if(!session||!state||disabled||state.running||!plateSettingsMatch||!validPlateConfig(plateConfig))return
  if(await commit({...session,plateConfig}))setMessage('Plate calculator settings applied to the live room. Timer and groups are unchanged.')
 }
 async function loadOverride(athleteId:string,station:NonNullable<ReturnType<typeof stationFor>>,value:string){
  if(!session||!state||state.running||disabled)return
  const key=loadKey(athleteId,station),loads={...session.loads}
  if(value.trim()==='')delete loads[key]
  else{const amount=Number(value);if(!Number.isFinite(amount)||amount<0){setMessage('Enter a nonnegative weight.');return};loads[key]=amount}
  await commit({...session,loads})
 }
 function playerRow(p:Athlete,current:string,i?:number,total?:number){
  return <div className="es-coach-player" key={p.id}><div className="es-coach-player-name"><span>{p.first_name} {p.last_name}</span>{current&&smartPlan&&<DraftAthleteTargets profile={smartPlan.profiles[p.id]} stations={smartPlan.stations}/>}</div>{i!==undefined&&<div className="es-order"><button type="button" disabled={i===0} aria-label={'Move '+p.first_name+' up'} onClick={()=>reorder(current,i,-1)}>↑</button><button type="button" disabled={i===(total??0)-1} aria-label={'Move '+p.first_name+' down'} onClick={()=>reorder(current,i,1)}>↓</button></div>}<select aria-label={'Training group for '+p.first_name+' '+p.last_name} value={current} onChange={e=>move(p.id,e.target.value)}><option value="">Unassigned</option>{groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></div>
 }
 const timerSettings=<section className="es-panel es-settings-panel">
   <details><summary><strong>Timer settings</strong><span>{defaults.work}s work · {defaults.rotate}s rotate · {defaults.rest}s rest</span></summary>
    <label>Progression mode<select disabled={groupBusy||(!showSetup&&!!state?.running)} value={autoBlocks?'auto':'manual'} onChange={e=>setAutoBlocks(e.target.value==='auto')}><option value="manual">Coach advances blocks</option><option value="auto">Fully automatic</option></select></label>
    <label>Block override<select disabled={groupBusy} value={overrideBlock?.id||''} onChange={e=>setOverrideId(e.target.value)}>{draftBlocks.length?draftBlocks.map(b=><option key={b.id} value={b.id}>{b.name}</option>):<option value="">No block selected</option>}</select></label>
    <label className="es-check"><input type="checkbox" checked={!!(overrideBlock&&blockTiming[overrideBlock.id])} disabled={!overrideBlock||groupBusy} onChange={e=>setOverride(e.target.checked)}/> Override selected block</label>
    <div className="es-timing">{(Object.keys(timingLabels) as (keyof Timing)[]).map(key=><label key={key}><span>{timingLabels[key]}</span><input type="number" min={1} max={1800} disabled={groupBusy} value={timing[key]} onChange={e=>modifyTiming(key,Number(e.target.value))}/><small>sec</small></label>)}</div>
    <div className="es-announce-setting"><label>Announcement delay <input type="number" min={0} max={15} step={1} disabled={groupBusy} value={announceDelay} onChange={e=>setAnnounceDelay(announcementSeconds(Number(e.target.value)))}/><small>sec</small></label><p className="es-muted">0 disables the visual delay. Enable sound on the TV itself.</p></div>
    {!showSetup&&<button className="es-full es-primary" disabled={disabled||!state||state.running} onClick={()=>void applyTiming()}>Apply timing to paused session</button>}
   </details>
 </section>
 const equipment=<PlateSettings config={plateConfig} setConfig={setPlateConfig} blocks={draftBlocks} apply={()=>void applyPlates()} canApply={!showSetup&&!disabled&&plateSettingsMatch&&!!state&&!state.running} changed={platesChanged} running={!!state?.running} setup={showSetup}/>
 const liveGroups=session&&state&&<section className="es-panel es-live-loads"><div className="es-panel-heading"><h2>Live station assignments</h2><span className="es-muted">{state.running?'Pause to edit target loads':'Weight overrides apply to this athlete and prescribed set'}</span></div><div className="es-group-grid">{session.groups.map(g=><section className="es-coach-group" key={g.id}><h3>{g.name}</h3>{g.players.map((p,i)=>{const joined=athleteJoinedForStep(session,p.id,state.step);const station=joined&&(effectivePhase(state.step)==='work'||effectivePhase(state.step)==='rotate')?stationFor(state.step,blocks[state.step.block],i,true):null;const load=station?targetLoad(session,p,station):null;const editable=station&&isWeight(station.exercise);const plates=station?plateBreakdown(session.plateConfig,station.exercise,load?.weight):null;return <div key={p.id} className="es-live-player"><div><strong>{p.first_name} {p.last_name}</strong><small>{!joined?'Waiting to join':station?.exercise.name||PHASE_LABEL[state.step.phase]}{load?.weight!=null?' · '+load.weight+' lb':load?.weight===null&&editable?' · '+load.text:''}</small></div>{editable&&station?<form key={loadKey(p.id,station)+'-'+(session.loads[loadKey(p.id,station)]??'auto')} onSubmit={e=>{e.preventDefault();void loadOverride(p.id,station,String(new FormData(e.currentTarget).get('load')||''))}}><input name="load" type="number" min={0} step="any" placeholder={load?.weight!=null?String(load.weight):'lb'} defaultValue={session.loads[loadKey(p.id,station)]??''} aria-label={'Target weight for '+p.first_name} disabled={disabled||state.running}/><button disabled={disabled||state.running}>Set</button></form>:<span>{load?.text||'—'}</span>}<PlateBreakdown result={plates}/></div>})}</section>)}</div></section>
 return <main className="es-coach es-simple-console">
  <header className="es-coach-header"><div><h1 className="es-console-title">Live session</h1><span className={'es-connection '+(sync.stale?'delayed':'')}>{sessionStatus}{sync.scope==='preview'?' · Preview':''}</span></div><div className="es-actions"><Link href="/admin/session/tv" className="es-gold" target="_blank" rel="noopener noreferrer">Open TV View ↗</Link></div></header>
  {(sync.error||message)&&<div className={'es-notice '+(sync.error||message.startsWith('Error')?'error':'')} role="status">{sync.error?'Sync error — '+sync.error:message} {sync.error&&<button onClick={()=>void sync.refresh()}>Retry</button>}</div>}
  {sync.loading||hydrated.current!==roomKey?<section className="es-panel"><p>{sync.error?'Unable to connect to the room. Retry above.':'Connecting to the shared session…'}</p></section>:showSetup?<>
   {editingSetup&&session&&<div className="es-edit-banner"><div><strong>Editing the paused room</strong><p>Preparing these groups will restart the workout from the beginning.</p></div><button onClick={cancelSetup} disabled={disabled||groupBusy}>Back to session</button></div>}
   <section className="es-panel es-setup">
    <div className="es-panel-heading"><h2><span className="es-step">1</span> Choose workout</h2><span className="es-muted">{selected?draftBlocks.length+' blocks':'Select a daily workout'}</span></div>
    <div className="es-form-grid es-session-workout-fields"><label>Date<input type="date" value={date} disabled={groupBusy} onChange={e=>{if(e.target.value===date)return;setDate(e.target.value);switchWorkout('')}}/></label><label>Team<select value={team} disabled={groupBusy} onChange={e=>changeTeam(e.target.value)}><option value="All">All teams</option>{teamOptions.map(t=><option key={t}>{t}</option>)}</select></label><label>Daily workout<select value={workoutId} disabled={groupBusy||workoutLoading} onChange={e=>switchWorkout(e.target.value)}><option value="">{workoutLoading?'Loading…':'Select a saved workout'}</option>{workouts.map(w=><option key={w.id} value={w.id}>{w.title} · {w.team_level}</option>)}{selected&&!workouts.some(w=>w.id===selected.id)&&<option value={selected.id}>{selected.title} · Prepared workout</option>}</select></label></div>
    {selected&&<div className="es-workout-preview">{draftBlocks.map(b=><span key={b.id}>{b.name}{b.superset?' · Superset':''}</span>)}</div>}
    {!workoutLoading&&!workouts.length&&!selected&&<p className="es-muted">No saved workouts for this date and team. <Link href="/admin/assign-workout">Build a workout</Link>.</p>}
   </section>
   <section className="es-panel es-roster-panel">
    <div className="es-panel-heading"><h2><span className="es-step">2</span> Who is here?</h2><span className="es-selection-count">{selectedParticipants.length} selected / {filtered.length} athletes</span></div>
    <fieldset disabled={groupBusy||rosterLoading} className="es-group-fieldset">
     <div className="es-roster-tools"><label className="es-roster-search">Find athlete<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search roster by name"/></label><div className="es-actions"><button type="button" onClick={()=>setSelection(filtered.map(p=>p.id))} disabled={!filtered.length}>Select all</button><button type="button" onClick={()=>setSelection([])} disabled={!participantIds.length}>Clear selection</button></div></div>
     {rosterLoading?<p className="es-muted">Loading roster…</p>:<div className="es-roster-cards">{visibleRoster.map(p=><label key={p.id} className={'es-roster-card'+(participantIds.includes(p.id)?' selected':'')}><input type="checkbox" checked={participantIds.includes(p.id)} onChange={e=>setSelection(e.target.checked?[...participantIds,p.id]:participantIds.filter(id=>id!==p.id))}/><span><strong>{p.first_name} {p.last_name}</strong>{team==='All'&&p.team_level&&<small>{p.team_level}</small>}</span></label>)}{!visibleRoster.length&&<p className="es-muted">No matching athletes.</p>}</div>}
     <p className="es-muted es-roster-note">Select only athletes participating in this live session. This does not change attendance records.</p>
    </fieldset>
    <button type="button" className="es-roster-refresh" onClick={()=>void loadRoster()} disabled={rosterLoading||groupBusy}>Refresh roster</button>
   </section>
   <section className="es-panel es-draft-groups">
    <div className="es-panel-heading"><h2><span className="es-step">3</span> Create groups</h2><span className="es-muted">{assigned.size} assigned / {selectedParticipants.length} selected</span></div>
    <fieldset disabled={groupBusy} className="es-group-fieldset">
     <div className="es-group-generation"><label>Number of groups<select value={count} onChange={e=>changeGroupCount(Number(e.target.value))}>{Array.from({length:12},(_,i)=><option key={i+1}>{i+1}</option>)}</select></label><label>Grouping method<select value={effectiveMethod} onChange={e=>setAssignmentMethod(e.target.value as 'plates'|'balanced')}><option value="plates" disabled={!!selected&&!groupingStations.length}>Similar barbell loads</option><option value="balanced">Balanced by headcount</option></select></label><button type="button" className="es-primary" disabled={rosterLoading||workoutLoading||!selected||!selectedParticipants.length||(effectiveMethod==='plates'&&!canSmartAssign)} onClick={()=>void autoAssign()}>{assigning?'Calculating…':'Create groups'}</button></div>
     <p className="es-muted es-method-note">{effectiveMethod==='plates'?canSmartAssign?plateGroupCount+' barbell exercise'+(plateGroupCount===1?'':'s')+' · Similar loads and evenly sized groups.':'Choose a workout with percentage-based barbell sets, or use balanced grouping.':'Distribute selected athletes evenly across the groups.'}</p>
     {selectedParticipants.length>0&&!assigned.size&&!manualGrouping&&<button type="button" className="es-roster-refresh" onClick={()=>setManualGrouping(true)}>Assign groups manually</button>}
     {(manualGrouping||assigned.size>0)&&<div className="es-group-setup es-selected-groups">{unassigned.length>0&&<aside className="es-coach-group"><h3>Not assigned ({unassigned.length})</h3><div className="es-unassigned">{unassigned.map(p=>playerRow(p,''))}</div></aside>}<div className="es-group-grid">{groups.map(g=><section key={g.id} className="es-coach-group"><h3>{g.name} <span>{g.players.length} athletes</span></h3>{g.players.map((p,i)=>playerRow(p,g.id,i,g.players.length))}{!g.players.length&&<p className="es-muted">No athletes assigned</p>}</section>)}</div></div>}
     {assigned.size>0&&<button type="button" className="es-clear-groups" onClick={rebuild}>Clear group assignments</button>}
     {smartPlan&&<SmartGroupDetails plan={smartPlan} groups={groups}/>}
    </fieldset>
   </section>
   {timerSettings}{equipment}
   <div className="es-session-footer"><div><strong>{selected?.title||'No workout selected'}</strong><span>{selectedParticipants.length} athletes · {populatedGroups(groups).length} groups · {nextStep}</span></div><button type="button" className="es-gold es-prepare" disabled={prepareDisabled} onClick={()=>void prepare()}>{busy?'Preparing…':editingSetup?'Prepare & restart session':'Prepare live session'}</button></div>
  </>:session&&state?<>
   <section className="es-panel es-active-summary"><div><span className="es-active-label">CURRENT LIVE SESSION</span><h2>{session.workout.title}</h2><p>{session.workout.team_level} · {session.workout.workout_date} · {session.groups.length} groups · {session.groups.reduce((n,g)=>n+g.players.length,0)} athletes</p></div><div className="es-actions"><button disabled={disabled||state.running} onClick={editSetup}>Edit setup</button><button type="button" className={state.step.phase==='done'?'es-gold es-complete':'es-danger es-complete'} disabled={disabled} onClick={()=>void completeSession()}>Complete session</button></div></section>
   {state.step.phase==='done'&&<div className="es-finished-banner"><strong>Workout finished.</strong> Complete the session to clear the TV and get ready for the next group.</div>}
   <div className="es-active-grid">
    <section className="es-panel"><div className="es-panel-heading"><h2>Daily workout</h2></div>{blocks.map((b,i)=><button type="button" className={'es-block-button '+(state.step.block===i?'active':'')} key={b.id+i} disabled={disabled} onClick={()=>void action('block',i)}><span className="es-block-letter">{String.fromCharCode(65+i)}</span><span><strong>{b.name}</strong><small>{b.superset?'Superset':'Standard'} · {b.exercises.length} exercises</small></span></button>)}</section>
    <section className="es-panel es-run-controls"><div className="es-panel-heading"><h2>Session controls</h2><span className="es-muted">{sessionStatus}</span></div><div className="es-coach-timer"><CircularTimer state={state} stale={sync.stale}/><div><strong>{blocks[state.step.block]?.name}</strong><p>Round {state.step.round+1} / {state.step.rounds}</p><p>Rotation {state.step.rotation+(effectivePhase(state.step)==='rotate'?2:1)} / {state.step.rotations}</p><p>{state.step.phase==='announce'?'NEXT: '+announcementLabel(state.step):PHASE_LABEL[state.step.phase]}</p></div></div>
     <div className="es-controls es-main-controls"><button className="es-gold" disabled={disabled||state.running||!state.step.durationMs} onClick={()=>void action('start')}>{state.remainingMs<state.totalMs?'Resume':'Start'}</button><button disabled={disabled||!state.running} onClick={()=>void action('pause')}>Pause</button><button className="es-primary" disabled={disabled||state.step.phase==='done'} onClick={()=>void action('next')}>{state.step.phase==='announce'?'Skip announcement →':'Next →'}</button></div>
     <div className="es-controls"><button disabled={disabled||!state.step.durationMs} onClick={()=>void action('minus')}>− 5 sec</button><button disabled={disabled||!state.step.durationMs} onClick={()=>void action('plus')}>+ 5 sec</button><button disabled={disabled||state.index===0} onClick={()=>void action('previous')}>← Previous</button><button className="es-danger" disabled={disabled||!state.step.durationMs} onClick={()=>void action('stop')}>Reset phase</button></div>
     <button className="es-full" disabled={disabled||state.step.phase==='done'} onClick={()=>void action('advanceBlock')}>Advance block →</button>
    </section>
   </div>
   {effectivePhase(state.step)!=='done'&&<section className="es-panel es-settings-panel es-late-arrival">
    <details><summary><strong>+ Add late athlete</strong><span>Keep the current session</span></summary>
     <p className="es-muted">Add a player who arrives late without restarting the workout. Pause the timer first.</p>
     <div className="es-late-fields">
      <label>Athlete<select value={lateAthleteId} disabled={disabled||rosterLoading} onChange={e=>setLateAthleteId(e.target.value)}><option value="">{rosterLoading?'Loading roster…':'Choose an athlete'}</option>{lateCandidates.map(p=><option key={p.id} value={p.id}>{p.last_name}, {p.first_name}{p.team_level?' · '+p.team_level:''}</option>)}</select></label>
      <label>Training group<select value={lateGroupId} disabled={disabled} onChange={e=>setLateGroupId(e.target.value)}><option value="">Choose a group</option>{session.groups.map(g=><option key={g.id} value={g.id}>{g.name} · {g.players.length} athletes</option>)}</select></label>
     </div>
     {lateGroupId&&<p className="es-muted" role="status">{latePlanText}</p>}
     {!rosterLoading&&!lateCandidates.length&&<p className="es-muted">Every roster athlete is already in a group.</p>}
     {state.running?<button className="es-full es-primary" disabled={disabled} onClick={()=>void action('pause')}>Pause to add athlete</button>:<button className="es-full es-gold" disabled={disabled||rosterLoading||!lateCandidates.some(p=>p.id===lateAthleteId)||!latePlan} onClick={()=>void addLatePlayer()}>{busy?'Saving…':'Add athlete to group'}</button>}
    </details>
   </section>}
   {liveGroups}
   {timerSettings}{equipment}
  </>:<section className="es-panel"><p>Room has no valid workout steps. Complete the session and prepare a new workout.</p><button className="es-danger" disabled={disabled} onClick={()=>{if(session&&window.confirm('Complete this room and return to setup?'))void commit(completeTrainingSession(session,sync.now))}}>Complete session</button></section>}
 </main>
}
