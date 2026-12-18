// A clock-driven, deterministic room schedule. No browser is responsible for
// advancing the shared state: every viewer projects the same saved timeline.
export type Athlete = { id: string; first_name: string; last_name: string; team_level: string | null }
export type TrainingGroup = { id: string; name: string; players: Athlete[] }
export type SetPrescription = { setNumber: number; targetReps: number; useMax: boolean; percent: number | null; maxLift: string | null }
export type Exercise = { name: string; mode?: string; block?: { id: string; name: string; superset: boolean }; sets: SetPrescription[] }
export type Workout = { id: string; workout_date: string; team_level: string; title: string; workout_data: { exercises: Exercise[] } }
export type Timing = { work: number; rotate: number; rest: number; exercise: number; block: number }
export type Phase = keyof Timing | 'hold' | 'done'
export type Block = { id: string; name: string; superset: boolean; exercises: (Exercise & { index: number })[] }
export type SessionData = {
  version: 1
  workout: Workout
  groups: TrainingGroup[]
  defaults: Timing
  blockTiming: Record<string, Timing>
  autoBlocks: boolean
  maxes: Record<string, Record<string, number>>
  loads: Record<string, number>
  clock: Clock
}
export type Clock = { index: number; remainingMs: number; totalMs: number; startedAt: number | null }
export type Station = { exercise: Exercise & { index: number }; set: SetPrescription }
export type Step = {
  phase: Phase; block: number; exercise: number; round: number; rounds: number
  rotation: number; rotations: number; stations: (Station | null)[]; durationMs: number
}
export type Projection = { index: number; remainingMs: number; totalMs: number; running: boolean; step: Step }
export const DEFAULT_TIMING: Timing = { work: 30, rotate: 15, rest: 60, exercise: 90, block: 90 }
export const PHASE_LABEL: Record<Phase,string> = {work:'WORK',rotate:'ROTATE',rest:'REST',exercise:'TRANSITION',block:'TRANSITION',hold:'WAITING FOR COACH',done:'COMPLETE'}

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
  return steps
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
  const rotation=(step.rotation+(upcoming&&step.phase==='rotate'?1:0))%step.rotations
  const slot=block.superset?(athletePosition+rotation)%step.rotations:(athletePosition-rotation+step.rotations)%step.rotations
  return step.stations[slot]||null
}
export function loadKey(athleteId:string,s:Station){return athleteId+'|'+s.exercise.index+'|'+s.set.setNumber}
export function normalizedLift(name:string){return name.trim().toLowerCase()}
export function targetLoad(session:SessionData, athlete:Athlete, station:Station): {weight:number|null; text:string} {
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
