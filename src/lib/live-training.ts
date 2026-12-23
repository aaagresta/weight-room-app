// A clock-driven, deterministic room schedule. No browser is responsible for
// advancing the shared state: every viewer projects the same saved timeline.
import type {PlateConfig} from './plate-calculator'

export type Athlete = { id: string; first_name: string; last_name: string; team_level: string | null }
export type TrainingGroup = { id: string; name: string; players: Athlete[] }
export function populatedGroups(groups:TrainingGroup[]):TrainingGroup[]{return groups.filter(g=>g.players.length>0)}
export function sameTrainingGroups(a:TrainingGroup[],b:TrainingGroup[]):boolean{
  const signature=(groups:TrainingGroup[])=>JSON.stringify(populatedGroups(groups).map(g=>[g.id,g.name,g.players.map(p=>p.id)]))
  return signature(a)===signature(b)
}
export function resizeTrainingGroups(groups:TrainingGroup[],count:number,newId:()=>string):TrainingGroup[]{
  const n=Math.min(12,Math.max(1,Math.floor(count)||1))
  return Array.from({length:n},(_,i)=>groups[i]||{id:newId(),name:'Group '+(i+1),players:[]})
}

export type SetPrescription = { setNumber: number; targetReps: number; useMax: boolean; percent: number | null; maxLift: string | null }
export type Exercise = { name: string; mode?: string; block?: { id: string; name: string; superset: boolean }; sets: SetPrescription[] }
export type Workout = { id: string; workout_date: string; team_level: string; title: string; workout_data: { exercises: Exercise[] } }
export type Timing = { work: number; rotate: number; rest: number; exercise: number; block: number }
export type TimerPhase = keyof Timing | 'hold' | 'done'
export type Phase = TimerPhase | 'announce'
export const DEFAULT_ANNOUNCEMENT_SECONDS = 3
export function announcementSeconds(n: number) { return Math.min(15, Math.max(0, Math.round(Number(n) || 0))) }
export type Block = { id: string; name: string; superset: boolean; exercises: (Exercise & { index: number })[] }
export type SessionData = {
  version: 1
  // New sessions get a stable identity; legacy rooms remain active until a coach completes them.
  sessionId?: string
  completedAt?: string
  rosterTeam?: string
  workout: Workout
  groups: TrainingGroup[]
  defaults: Timing
  blockTiming: Record<string, Timing>
  autoBlocks: boolean
  // Optional to preserve the exact timeline indices of existing saved sessions.
  announcementSeconds?: number
  maxes: Record<string, Record<string, number>>
  loads: Record<string, number>
  plateConfig?: PlateConfig
  clock: Clock
}
export type Clock = { index: number; remainingMs: number; totalMs: number; startedAt: number | null }
export type Station = { exercise: Exercise & { index: number }; set: SetPrescription }
export type Step = {
  phase: Phase; announces?: TimerPhase; block: number; exercise: number; round: number; rounds: number
  rotation: number; rotations: number; stations: (Station | null)[]; durationMs: number
}
export type Projection = { index: number; remainingMs: number; totalMs: number; running: boolean; step: Step }
export const DEFAULT_TIMING: Timing = { work: 30, rotate: 15, rest: 60, exercise: 90, block: 90 }
export const PHASE_LABEL: Record<Phase,string> = {work:'WORK',rotate:'ROTATE',rest:'REST',exercise:'TRANSITION',block:'TRANSITION',hold:'WAITING FOR COACH',done:'COMPLETE',announce:'GET READY'}

export function blocksOf(workout: Workout): Block[] {
  const blocks: Block[] = []
  for (const [index, exercise] of (workout.workout_data?.exercises || []).entries()) {
    if (!exercise.sets?.length) continue
    const id = exercise.block?.id || 'legacy'
    const last = blocks[blocks.length - 1]
    const entry = { ...exercise, index }
    if (last?.id === id) last.exercises.push(entry)
    else blocks.push({ id, name: exercise.block?.name || 'Workout', superset: !!exercise.block?.superset, exercises: [entry] })
  }
  return blocks
}

export function seconds(n: number) { return Math.min(1800, Math.max(1, Math.round(Number(n) || 1))) }
export function isTime(ex: Exercise) { return ex.mode === 'timed' || ex.mode === 'duration' }
export function isWeight(ex: Exercise) { return !ex.mode || ex.mode === 'weighted' }
export function unit(ex: Exercise) { return isTime(ex) ? 'sec' : ex.mode === 'distance' ? 'yd' : 'reps' }
export function prescription(station: Station) {
  const {exercise, set} = station
  return set.targetReps + ' ' + unit(exercise) + (isWeight(exercise) && set.useMax && set.percent != null ? ' @ ' + set.percent + '%' : '')
}

export function buildTimeline(session: Omit<SessionData,'clock'> | SessionData): Step[] {
  const blocks = blocksOf(session.workout)
  const maxGroup = Math.max(1, ...session.groups.map(g => g.players.length))
  const steps: Step[] = []
  blocks.forEach((block, bi) => {
    const config = session.blockTiming[block.id] || session.defaults
    const batches = block.superset ? [block.exercises] : block.exercises.map(ex => [ex])
    batches.forEach((exercises, ei) => {
      const rounds = Math.max(...exercises.map(ex => ex.sets.length))
      const rotations = Math.max(maxGroup, exercises.length)
      for (let round = 0; round < rounds; round++) {
        const stations: (Station|null)[] = Array.from({length:rotations}, (_,i) => {
          const exercise = exercises[i]
          const set = exercise?.sets[round]
          return exercise && set ? {exercise,set} : null
        })
        const timed = Math.max(0, ...stations.flatMap(s=>s && isTime(s.exercise) ? [s.set.targetReps] : []))
        const workMs = Math.max(seconds(config.work), timed) * 1000
        for(let rotation=0;rotation<rotations;rotation++) {
          const base = {block:bi,exercise:ei,round,rounds,rotation,rotations,stations}
          steps.push({...base,phase:'work',durationMs:workMs})
          if(rotation+1<rotations) steps.push({...base,phase:'rotate',durationMs:seconds(config.rotate)*1000})
          else if(round+1<rounds) steps.push({...base,phase:'rest',durationMs:seconds(config.rest)*1000})
          else if(ei+1<batches.length) steps.push({...base,phase:'exercise',durationMs:seconds(config.exercise)*1000})
          else if(bi+1<blocks.length) steps.push({...base,phase:session.autoBlocks?'block':'hold',durationMs:session.autoBlocks?seconds(config.block)*1000:0})
          else steps.push({...base,phase:'done',durationMs:0})
        }
      }
    })
  })
  const delay=announcementSeconds(session.announcementSeconds ?? 0)*1000
  if(!delay)return steps
  // Announcements are real shared timeline phases, never local UI timeouts.
  // Copy the upcoming phase's context so all viewers see the same next assignments.
  return steps.flatMap((step,i)=>i&&steps[i-1].durationMs>0
    ? [{...step,phase:'announce' as const,announces:step.phase as TimerPhase,durationMs:delay},step]
    : [step])
}

export const ANNOUNCEMENT_LABEL:Record<TimerPhase,string> = {
  work:'GET READY TO LIFT',rotate:'ROTATE STATIONS',rest:'REST & RECOVER',
  exercise:'CHANGE EXERCISES',block:'NEXT BLOCK',hold:'WAIT FOR COACH',done:'WORKOUT COMPLETE'
}
export function effectivePhase(step:Step):TimerPhase {return step.phase==='announce'?step.announces||'work':step.phase}
export function announcementLabel(step:Step) {return ANNOUNCEMENT_LABEL[effectivePhase(step)]}

// Match by the actual workout phase, not numeric index, when a coach changes
// the delay on a paused room. Keep the same phase (or its upcoming timer).
export function remapPhase(old:Step,steps:Step[]):number {
  const matchingPhase=(s:Step)=>s.block===old.block&&s.exercise===old.exercise&&s.round===old.round&&s.rotation===old.rotation
    &&effectivePhase(s)===effectivePhase(old)
  const exact=steps.findIndex(s=>matchingPhase(s)&&s.phase===old.phase)
  if(exact>=0)return exact
  const fallback=steps.findIndex(s=>matchingPhase(s)&&s.phase===effectivePhase(old))
  if(fallback>=0)return fallback
  // Hold/block switches are possible when the progression mode changes.
  const boundary=steps.findIndex(s=>s.block===old.block&&s.exercise===old.exercise&&s.round===old.round&&s.rotation===old.rotation
    &&s.phase!=='announce'&&(s.phase==='block'||s.phase==='hold'))
  return boundary>=0?boundary:0
}

// Older sessions predate the announcement preference. Upgrade paused sessions
// on read and before their next write, preserving the exact exercise/round/
// rotation and remaining time. Never insert delays into an already running
// legacy clock: that could rewind the room to an earlier set. Explicit zero is
// a real coach preference and must remain off.
export function upgradeAnnouncementSession(session:SessionData):SessionData {
  if(session.completedAt||session.announcementSeconds!=null||session.clock.startedAt!==null)return session
  const legacy=buildTimeline(session)
  if(!legacy.length)return session
  const oldIndex=Math.min(legacy.length-1,Math.max(0,session.clock.index))
  const upgraded={...session,announcementSeconds:DEFAULT_ANNOUNCEMENT_SECONDS}
  const steps=buildTimeline(upgraded)
  const index=remapPhase(legacy[oldIndex],steps)
  return {...upgraded,clock:{...session.clock,index}}
}

export type Cue = TimerPhase | 'start'
export type CueSnapshot = {index:number;phase:Phase;target:TimerPhase;running:boolean;elapsedMs:number}
// Avoid duplicate tones on every render, on initial load/reconnect, or when
// a background tab wakes after missing several phases.
export function cueSnapshot(view:Projection):CueSnapshot {
  return {index:view.index,phase:view.step.phase,target:effectivePhase(view.step),running:view.running,elapsedMs:Math.max(0,view.totalMs-view.remainingMs)}
}
export function phaseCue(previous:CueSnapshot|null,current:CueSnapshot):Cue|null {
  if(!previous)return null
  if(previous.index===current.index&&previous.phase===current.phase&&previous.target===current.target){
    return !previous.running&&current.running&&current.elapsedMs<=2500
      ? (current.phase==='announce'?current.target:current.phase==='work'?'work':'start'):null
  }
  if(current.index!==previous.index+1||!previous.running||current.elapsedMs>3500||(!current.running&&current.phase!=='hold'&&current.phase!=='done'))return null
  if(current.phase==='announce')return current.target
  if(previous.phase==='announce')return current.running?'start':null
  return current.target
}

export function initialClock(timeline: Step[], index = 0): Clock {
  const totalMs = timeline[index]?.durationMs || 0
  return { index, remainingMs: totalMs, totalMs, startedAt: null }
}
export function project(timeline: Step[], clock: Clock, now: number): Projection | null {
  if (!timeline.length) return null
  let index=Math.min(timeline.length-1,Math.max(0,clock.index))
  let remaining=Math.max(0,clock.remainingMs), total=Math.max(remaining,clock.totalMs)
  let elapsed=clock.startedAt === null ? 0 : Math.max(0,now-clock.startedAt)
  const running=clock.startedAt!==null
  while (running && timeline[index].durationMs>0 && elapsed>=remaining && index<timeline.length-1) {
    elapsed-=remaining; index++; remaining=timeline[index].durationMs; total=remaining
    if(!remaining) break
  }
  const step=timeline[index]
  return {index,remainingMs:step.durationMs?Math.max(0,remaining-elapsed):0,totalMs:step.durationMs?total:0,running:running&&step.durationMs>0,step}
}
export function clockAt(state: Projection, now: number, running = state.running): Clock {
  return {index:state.index,remainingMs:state.remainingMs,totalMs:state.totalMs,startedAt:running&&state.step.durationMs>0?now:null}
}
export function stationFor(step:Step, block:Block, athletePosition:number, upcoming=false): Station|null {
  const rotation=(step.rotation+(upcoming&&effectivePhase(step)==='rotate'?1:0))%step.rotations
  const slot=block.superset?(athletePosition+rotation)%step.rotations:(athletePosition-rotation+step.rotations)%step.rotations
  return step.stations[slot]||null
}
export function loadKey(athleteId:string,s:Station){return athleteId+'|'+s.exercise.index+'|'+s.set.setNumber}
export function normalizedLift(name:string){return name.trim().toLowerCase()}
export function targetLoad(session:Pick<SessionData,'maxes'|'loads'>, athlete:Athlete, station:Station): {weight:number|null; text:string} {
  if(!isWeight(station.exercise))return {weight:null,text:station.set.targetReps+' '+unit(station.exercise)}
  const override=session.loads[loadKey(athlete.id,station)]
  if(Number.isFinite(override)&&override>=0)return {weight:override,text:override+' lb'}
  const {set,exercise}=station
  if(!set.useMax||!set.percent||set.percent<=0)return {weight:null,text:'Coach sets load'}
  const max=session.maxes[athlete.id]?.[normalizedLift(set.maxLift||exercise.name)]
  if(!Number.isFinite(max)||max<=0)return {weight:null,text:'Max missing'}
  const weight=Math.round(max*set.percent/100/5)*5
  return {weight,text:weight+' lb'}
}
export function clockText(ms:number){const n=Math.max(0,Math.ceil(ms/1000));return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')}
export function firstStep(timeline:Step[],block:number){return timeline.findIndex(s=>s.block===block&&s.phase==='work')}



// Closing a room is a revisioned state transition, not a destructive delete.
// Preserve the last room snapshot and stop its clock. Both coach and TV treat
// a closed room as idle, and the next preparation replaces that snapshot.
export function activeTrainingSession(payload:SessionData|null|undefined):SessionData|undefined {
  return payload && !payload.completedAt ? payload : undefined
}
export function trainingRoomLifecycleKey(payload:SessionData|null|undefined):string {
  if(!payload)return 'empty'
  const identity=payload.sessionId||'legacy:'+payload.workout.id
  return payload.completedAt?'completed:'+identity+':'+payload.completedAt:'active:'+identity
}
export function completeTrainingSession(payload:SessionData,now:number):SessionData {
  if(payload.completedAt)return payload
  const state=project(buildTimeline(payload),payload.clock,now)
  return {...payload,completedAt:new Date(now).toISOString(),clock:state?clockAt(state,now,false):{...payload.clock,startedAt:null}}
}
// Changing the list of present athletes removes deselected players from the
// draft; no athlete outside the explicitly selected roster can enter a room.
export function retainSelectedGroups(groups:TrainingGroup[],selectedIds:readonly string[]):TrainingGroup[]{
  const selected=new Set(selectedIds)
  return groups.map(group=>({...group,players:group.players.filter(player=>selected.has(player.id))}))
}
export function groupAssignmentsMatch(groups:TrainingGroup[],selectedIds:readonly string[]):boolean {
  const selected=new Set(selectedIds)
  const assigned=groups.flatMap(group=>group.players.map(player=>player.id))
  return selected.size>0 && assigned.length===selected.size && new Set(assigned).size===assigned.length && assigned.every(id=>selected.has(id))
}

export function freshTrainingGroups(previous:SessionData|undefined,newId:()=>string){
  const count=Math.min(12,Math.max(1,previous?.groups.length||4))
  return {count,groups:resizeTrainingGroups([],count,newId),participantIds:[] as string[]}
}
export function roomRosterTeam(payload:SessionData|undefined):string {
  if(!payload)return 'All'
  if(payload.rosterTeam)return payload.rosterTeam
  return payload.groups.some(group=>group.players.some(player=>player.team_level!==payload.workout.team_level))?'All':payload.workout.team_level
}
