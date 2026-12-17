'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '../../../lib/supabase'
import { Countdown } from './countdown'
import { measurementType, type MeasurementType } from '@/lib/exercise-measurement'
import { isLoggedSet, measurementUnit, type WorkoutMeasurements } from '@/lib/workout-logging'
import { safeExerciseVideoUrl } from '@/lib/exercise-video'
import { orderWorkoutSets, workoutBlockLabel, type WorkoutBlock } from '@/lib/workout-blocks'

type Athlete = {
  id: string
  first_name: string
  last_name: string
  team_level: string | null
}

type WorkoutSet = {
  setNumber: number
  targetReps: number
  percent: number | null
  useMax: boolean
  maxLift: string | null
}

type WorkoutExercise = {
  name: string
  block?: WorkoutBlock
  mode?: MeasurementType
  description?: string
  videoUrl?: string | null
  sets: WorkoutSet[]
}

type DailyWorkout = {
  id: string
  workout_date: string
  team_level: string
  title: string
  workout_data: {
    exercises: WorkoutExercise[]
  }
}

type PlayerWorkoutLog = WorkoutMeasurements & {
  id: string
  athlete_id: string
  workout_id: string | null
  workout_date: string
  exercise: string
  set_number: number
  target_reps: number | null
  reps_completed: number | null
  weight: number | null
  notes: string | null
}

type PlayerLiftMax = {
  id: string
  athlete_id: string
  lift_name: string
  max_weight: number
  estimated_one_rm: number | null
  tested_on: string | null
  notes: string | null
}

type SetForm = { weight: string; notes: string; reps: string; amount: string }
const emptySetForm: SetForm = { weight: '', notes: '', reps: '', amount: '' }

function workoutSets(workout: DailyWorkout | null) {
  return orderWorkoutSets<WorkoutSet, WorkoutExercise>(workout?.workout_data?.exercises || []).map(({exercise, set, block, round}) => ({
    exercise: exercise.name,
    mode: measurementType(exercise.mode),
    description: exercise.description,
    set, block, round,
    videoUrl: safeExerciseVideoUrl(exercise.videoUrl),
  }))
}

function savedSet(logs: PlayerWorkoutLog[], entry: ReturnType<typeof workoutSets>[number]) {
  return logs.some(log => log.exercise === entry.exercise && log.set_number === entry.set.setNumber && isLoggedSet(log, entry.mode))
}

export default function PlayerWorkoutPage() {
  const router = useRouter()
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())

  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [message, setMessage] = useState('')
  const [completedAt, setCompletedAt] = useState<string | null>(null)
  const [activeIndex, setActiveIndex] = useState(0)
  const savingRef = React.useRef(false)

  const [athlete, setAthlete] = useState<Athlete | null>(null)
  const [workout, setWorkout] = useState<DailyWorkout | null>(null)
  const [logs, setLogs] = useState<PlayerWorkoutLog[]>([])
  const [maxes, setMaxes] = useState<PlayerLiftMax[]>([])

  const [formState, setFormState] = useState<
    Record<string, SetForm>
  >({})

  useEffect(() => {
    loadPlayerWorkout()
  }, [])

  async function handleLogout() {
    await supabase.auth.signOut()
    router.push('/login')
  }

  async function loadPlayerWorkout() {
    setLoading(true)
    setMessage('')

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser()

    if (userError || !user) {
      router.push('/login')
      return
    }

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('role, athlete_id, approval_status')
      .eq('id', user.id)
      .single()

    if (profileError || !profile) {
      router.push('/login')
      return
    }

    if (profile.approval_status !== 'approved' || profile.role !== 'player') {
      router.push('/login')
      return
    }

    if (!profile.athlete_id) {
      setMessage('Your account is not connected to a player profile yet.')
      setLoading(false)
      return
    }

    const { data: athleteData, error: athleteError } = await supabase
      .from('athletes')
      .select('id, first_name, last_name, team_level')
      .eq('id', profile.athlete_id)
      .single()

    if (athleteError || !athleteData) {
      setMessage('Could not load your player profile.')
      setLoading(false)
      return
    }

    setAthlete(athleteData as Athlete)

    const assignmentId = new URLSearchParams(window.location.search).get('assignment')
    let assignmentWorkoutId: string | undefined
    if (assignmentId !== null) {
      if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(assignmentId)) {
        setMessage('Could not open this workout assignment.')
        setLoading(false)
        return
      }

      const { data: assignment, error } = await supabase.from('workout_assignments')
        .select('workout_id').eq('id', assignmentId).eq('is_visible', true)
        .lte('assigned_date', today).maybeSingle()
      if (error || !assignment) {
        setMessage('Could not open this assignment. Check your training schedule for available workouts.')
        setLoading(false)
        return
      }
      assignmentWorkoutId = assignment.workout_id
    }

    const workoutQuery = supabase.from('daily_workouts').select('*')
    let { data: workoutData, error: workoutError } = await (assignmentWorkoutId
      ? workoutQuery.eq('id', assignmentWorkoutId)
      : workoutQuery.eq('workout_date', today).eq('team_level', athleteData.team_level || '')
        .order('created_at', { ascending: false }).limit(1)
    ).maybeSingle()

    // Prefer today's assignment and resume the latest unfinished earlier workout when no workout is scheduled today.
    if (!assignmentWorkoutId && !workoutError && !workoutData) {
      const [previousLogs, submissions] = await Promise.all([
        supabase.from('player_workout_logs').select('workout_id').eq('athlete_id', athleteData.id).lt('workout_date', today).not('workout_id', 'is', null).order('workout_date', { ascending: false }),
        supabase.from('player_workout_completions').select('workout_id').eq('athlete_id', athleteData.id),
      ])
      if (previousLogs.error || submissions.error) {
        workoutError = previousLogs.error || submissions.error
      } else {
        const submitted = new Set(submissions.data?.map(row => row.workout_id))
        const unfinished = [...new Set(previousLogs.data?.map(row => row.workout_id))].filter(id => !submitted.has(id))
        if (unfinished.length) {
          const result = await supabase.from('daily_workouts').select('*').in('id', unfinished)
            .eq('team_level', athleteData.team_level || '').order('workout_date', { ascending: false }).limit(1).maybeSingle()
          workoutData = result.data
          workoutError = result.error
        }
      }
    }

    if (workoutError) {
      setMessage(`Could not load the workout: ${workoutError.message}`)
      setLoading(false)
      return
    }

    if (!workoutData) {
      setWorkout(null)
      setLogs([])
      setMaxes([])
      setLoading(false)
      return
    }

    setWorkout(workoutData as DailyWorkout)

    const [logsResult, maxesResult, completionResult] = await Promise.all([
      supabase
        .from('player_workout_logs')
        .select('*')
        .eq('athlete_id', athleteData.id)
        .eq('workout_date', workoutData.workout_date)
        .eq('workout_id', workoutData.id),

      supabase
        .from('player_lift_maxes')
        .select('*')
        .eq('athlete_id', athleteData.id),
      supabase.from('player_workout_completions').select('completed_at').eq('athlete_id', athleteData.id).eq('workout_id', workoutData.id).maybeSingle(),
    ])

    if (logsResult.error) {
      setMessage(`Could not load saved sets: ${logsResult.error.message}`)
      setLoading(false)
      return
    }

    if (maxesResult.error) {
      setMessage(`Could not load lift maxes: ${maxesResult.error.message}`)
      setLoading(false)
      return
    }

    const savedLogs = (logsResult.data as PlayerWorkoutLog[]) || []
    const savedMaxes = (maxesResult.data as PlayerLiftMax[]) || []

    setLogs(savedLogs)
    setMaxes(savedMaxes)
    setCompletedAt(completionResult.data?.completed_at ?? null)
    const firstIncomplete = workoutSets(workoutData as DailyWorkout).findIndex(entry => !savedSet(savedLogs, entry))
    setActiveIndex(firstIncomplete < 0 ? 0 : firstIncomplete)
    if (completionResult.error) setMessage('Error loading final submission status: ' + completionResult.error.message)

    const nextFormState: Record<string, SetForm> = {}

    savedLogs.forEach((log) => {
      const key = `${log.exercise}__${log.set_number}`
      nextFormState[key] = {
        weight: log.weight?.toString() || '',
        notes: log.notes || '',
        amount: (log.seconds_completed ?? log.distance_completed)?.toString() ?? '',
        reps: log.reps_completed?.toString() || '',
      }
    })

    setFormState(nextFormState)
    setLoading(false)
  }

  function getSetKey(exerciseName: string, setNumber: number) {
    return `${exerciseName}__${setNumber}`
  }

  function updateSetField(
    exerciseName: string,
    setNumber: number,
    field: keyof SetForm,
    value: string
  ) {
    const key = getSetKey(exerciseName, setNumber)

    setFormState((prev) => ({
      ...prev,
      [key]: {
        ...(prev[key] ?? emptySetForm),
        [field]: value,
      },
    }))
  }

  function findLiftMax(liftName: string | null) {
    if (!liftName) return null
    return (
      maxes.find(
        (max) => max.lift_name.trim().toLowerCase() === liftName.trim().toLowerCase()
      ) || null
    )
  }

  function calculateTargetWeight(percent: number | null, liftName: string | null) {
    if (percent === null || !liftName) return null

    const liftMax = findLiftMax(liftName)
    if (!liftMax) return null

    const rawWeight = liftMax.max_weight * (percent / 100)
    const rounded = Math.round(rawWeight / 5) * 5
    return rounded
  }

  const orderedSets = useMemo(() => workoutSets(workout), [workout])
  const completedKeys = new Set(orderedSets.filter(entry => savedSet(logs, entry))
    .map(({ exercise, set }) => getSetKey(exercise, set.setNumber)))
  const totalSetCount = orderedSets.length
  const completedSetCount = completedKeys.size

  async function saveSet(exercise: string, set: WorkoutSet, mode: MeasurementType) {
    if (!athlete || !workout || savingRef.current || completedAt) return
    const key = getSetKey(exercise, set.setNumber)
    const current = formState[key] ?? emptySetForm
    const weighted = mode === 'weighted'
    const hasReps = weighted || mode === 'reps'
    const hasTime = mode === 'timed' || mode === 'duration'
    const target = weighted && set.useMax ? calculateTargetWeight(set.percent, set.maxLift) : null
    const weight = weighted ? (current.weight.trim() === '' ? target : Number(current.weight)) : null
    const reps = hasReps ? (current.reps.trim() === '' ? set.targetReps : Number(current.reps)) : null
    const amount = current.amount.trim() === '' ? null : Number(current.amount)
    const values = {
      measurement_type: mode,
      weight,
      reps_completed: reps,
      seconds_completed: hasTime ? amount : null,
      distance_completed: mode === 'distance' ? amount : null,
    }
    if (!isLoggedSet(values, mode) || (reps !== null && !Number.isInteger(reps)) || (hasTime && !Number.isInteger(amount))) {
      setMessage(`Error: enter valid completed ${measurementUnit(mode)}${weighted ? ' and weight' : ''}.`)
      return
    }
    savingRef.current = true
    setSubmitting(true)
    setMessage('')
    try {
      const {data,error} = await supabase.from('player_workout_logs').upsert({
        athlete_id: athlete.id,
        workout_id: workout.id,
        workout_date: workout.workout_date,
        session_date: today,
        team_level: workout.team_level,
        workout_name: workout.title,
        exercise,
        set_number: set.setNumber,
        target_reps: hasReps ? set.targetReps : null,
        target_seconds: hasTime ? set.targetReps : null,
        target_distance: mode === 'distance' ? set.targetReps : null,
        notes: current.notes.trim() || null,
        ...values,
      },{onConflict:'athlete_id,workout_id,exercise,set_number'}).select('*').single()
      if (error || !data) throw new Error(error?.message || 'No saved set returned')
      const nextLogs = [...logs.filter(l => getSetKey(l.exercise,l.set_number) !== key), data as PlayerWorkoutLog]
      setLogs(nextLogs)
      setFormState(prev => ({ ...prev, [key]: {
        ...current, weight: weight?.toString() ?? '', reps: reps?.toString() ?? '',
      } }))
      const nextIndex = orderedSets.findIndex((entry, i) => i > activeIndex && !savedSet(nextLogs, entry))
      const firstIncomplete = orderedSets.findIndex(entry => !savedSet(nextLogs, entry))
      if (nextIndex >= 0 || firstIncomplete >= 0) setActiveIndex(nextIndex >= 0 ? nextIndex : firstIncomplete)
      setMessage('Set saved. ' + (firstIncomplete < 0 ? 'All sets logged. Finish your workout below.' : 'Ready for the next set.'))
    } catch (e) { setMessage('Error saving set: ' + (e instanceof Error ? e.message : String(e))) }
    finally { savingRef.current=false; setSubmitting(false) }
  }

  async function submitWorkout() {
    if (!athlete || !workout || savingRef.current || completedAt || totalSetCount === 0 || completedSetCount !== totalSetCount) return
    savingRef.current=true
    setSubmitting(true)
    setMessage('')
    try {
      const {error} = await supabase.from('player_workout_completions').upsert({athlete_id:athlete.id,workout_id:workout.id},{onConflict:'athlete_id,workout_id',ignoreDuplicates:true})
      if (error) throw error
      const {data,error:readError} = await supabase.from('player_workout_completions').select('completed_at').eq('athlete_id',athlete.id).eq('workout_id',workout.id).single()
      if (readError || !data) throw readError || new Error('Unable to verify completion')
      setCompletedAt(data.completed_at)
      setMessage('Workout logged successfully!')
    } catch (e) { setMessage('Error finishing workout: ' + (e && typeof e === 'object' && 'message' in e ? String(e.message) : String(e))) }
    finally {savingRef.current=false;setSubmitting(false)}
  }

  if (loading) {
    return (
      <div style={pageStyle}>
        <div style={shellStyle}>Loading...</div>
      </div>
    )
  }

  return (
    <div style={pageStyle}>
      <div style={shellStyle}>
        <div style={headerStyle}>
          <div>
            <h1 style={{ marginBottom: 8 }}>My Workout</h1>

            {athlete && (
              <p style={{ color: '#536278', margin: 0 }}>
                {athlete.first_name} {athlete.last_name}
                {athlete.team_level ? ` • ${athlete.team_level}` : ''}
              </p>
            )}
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <a href="/player/dashboard" style={dashboardLinkStyle}>
              Dashboard
            </a>

            <button onClick={handleLogout} style={logoutButtonStyle}>
              Log Out
            </button>
          </div>
        </div>

        {message && (
          <div
            style={{
              marginBottom: 16,
              padding: 12,
              borderRadius: 10,
              backgroundColor: '#ffffff',
              border: '1px solid #3f3f46',
              color:
                message.startsWith('Error') || message.startsWith('Could not')
                  ? '#a61b1b'
                  : '#166534',
            }}
          >
            {message}
          </div>
        )}

        {!workout ? (
          <div style={panelStyle}>
            <h2 style={{ marginTop: 0 }}>No Workout Assigned</h2>
            <p style={{ color: '#536278' }}>
              There is no workout available here.
            </p>
            <a href="/player/upcoming-workouts" style={dashboardLinkStyle}>View training schedule</a>
          </div>
        ) : (
          <>
            <div style={summaryBarStyle}>
              <div style={summaryItemStyle}>
                <div style={summaryLabelStyle}>Workout</div>
                <div style={summaryValueStyle}>{workout.title}</div>
              </div>

              <div style={summaryItemStyle}>
                <div style={summaryLabelStyle}>Date</div>
                <div style={summaryValueStyle}>{workout.workout_date}</div>
              </div>

              <div style={summaryItemStyle}>
                <div style={summaryLabelStyle}>Completed</div>
                <div style={summaryValueStyle}>
                  {completedSetCount}/{totalSetCount}
                </div>
              </div>
            </div>

            <progress aria-label="Workout progress" value={completedSetCount} max={totalSetCount || 1} style={{width:'100%',height:14,accentColor:'#d6a62c',marginBottom:16}} />
            {completedAt ? <div style={panelStyle}><h2>Workout logged</h2><p>All sets saved and workout submitted.</p><a href="/player/dashboard" style={dashboardLinkStyle}>Return to dashboard</a></div> : <>
              <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit, minmax(min(100%, 340px), 1fr))',gap:16,alignItems:'start'}}>
              {orderedSets[activeIndex] && (() => {
                const {exercise,set,videoUrl,mode,description,block,round} = orderedSets[activeIndex]
                const key = getSetKey(exercise,set.setNumber)
                const current = formState[key] ?? emptySetForm
                const target = mode === 'weighted' && set.useMax ? calculateTargetWeight(set.percent,set.maxLift) : null
                return <div style={panelStyle}>
                  <p style={summaryLabelStyle}>Set {activeIndex+1} of {totalSetCount} · {completedKeys.has(key) ? 'Saved' : 'Not yet logged'}</p>
                  {block && <p style={{fontSize:13,fontWeight:700,color:'#735719'}}> {workoutBlockLabel(block)}{round !== null ? ' · Round ' + round : ''}</p>}
                  <h2 style={exerciseTitleStyle}>{exercise}</h2>
                  {videoUrl && <a href={videoUrl} target="_blank" rel="noopener noreferrer" style={{...dashboardLinkStyle,display:'inline-block',backgroundColor:'#10233f',color:'#ffffff',fontWeight:700,marginBottom:8}}>▶ Watch Demonstration ↗</a>}
                  {description && <p>{description}</p>}
                  <p>Set {set.setNumber} · {set.targetReps} {measurementUnit(mode)}{mode === 'weighted' && set.useMax && set.percent !== null ? ' @ '+set.percent+'%' : ''}</p>
                  {target !== null && <p style={targetWeightStyle}>Target weight: {target} lbs</p>}
                  <div style={mobileFieldStackStyle}>
                    {mode === 'weighted' && <label style={labelStyle}>Weight (lbs)<input type="number" inputMode="decimal" min="0" step="any" disabled={submitting} value={current.weight} placeholder={target === null ? 'Enter weight' : String(target)} onChange={e=>updateSetField(exercise,set.setNumber,'weight',e.target.value)} style={inputStyle}/></label>}
                    {(mode === 'weighted' || mode === 'reps') && <label style={labelStyle}>Reps completed<input type="number" inputMode="numeric" min="0" step="1" disabled={submitting} value={current.reps} placeholder={String(set.targetReps)} onChange={e=>updateSetField(exercise,set.setNumber,'reps',e.target.value)} style={inputStyle}/></label>}
                    {(mode === 'timed' || mode === 'duration') && <Countdown key={key} seconds={set.targetReps} disabled={submitting}
                      onElapsed={seconds => updateSetField(exercise, set.setNumber, 'amount', String(seconds))} />}
                    {(mode === 'timed' || mode === 'duration' || mode === 'distance') && <label style={labelStyle}>
                      Completed {measurementUnit(mode)}
                      <input type="number" min="0" step={mode === 'distance' ? 'any' : '1'} disabled={submitting}
                        value={current.amount} onChange={e => updateSetField(exercise, set.setNumber, 'amount', e.target.value)} style={inputStyle} />
                    </label>}
                    <label style={labelStyle}>Notes (optional)<input disabled={submitting} value={current.notes} onChange={e=>updateSetField(exercise,set.setNumber,'notes',e.target.value)} style={inputStyle}/></label>
                    <button disabled={submitting} onClick={()=>saveSet(exercise,set,mode)} style={submitWorkoutButtonStyle}>{submitting ? 'Saving…' : completedKeys.has(key) ? 'Update set & continue' : 'Complete set & continue'}</button>
                  </div>
                  <div style={{display:'flex',justifyContent:'space-between',marginTop:16,gap:8}}>
                    <button style={dashboardLinkStyle} disabled={submitting || activeIndex===0} onClick={()=>setActiveIndex(i=>i-1)}>Previous set</button>
                    <button style={dashboardLinkStyle} disabled={submitting || activeIndex>=totalSetCount-1} onClick={()=>setActiveIndex(i=>i+1)}>Next set</button>
                  </div>
                </div>
              })()}
              <div style={panelStyle}><h2>Workout checklist</h2>{orderedSets.map(({exercise,set,block,round},i)=><React.Fragment key={i}>{block && (i===0 || orderedSets[i-1].block?.id!==block.id) && <h3 style={{fontSize:14,margin:'14px 0 8px',color:'#735719'}}>{workoutBlockLabel(block)}</h3>}<button disabled={submitting} onClick={()=>setActiveIndex(i)} style={{...dashboardLinkStyle,display:'block',width:'100%',textAlign:'left',marginBottom:8,borderColor:i===activeIndex?'#d6a62c':'#cbd5e1'}}>{completedKeys.has(getSetKey(exercise,set.setNumber))?'✓':'○'} {exercise} · {round!==null?'Round '+round+' · ':''}Set {set.setNumber}</button></React.Fragment>)}</div>
              </div>
              <div style={submitBarStyle}><button onClick={submitWorkout} disabled={submitting || totalSetCount===0 || completedSetCount!==totalSetCount} style={{...submitWorkoutButtonStyle,opacity:totalSetCount>0 && completedSetCount===totalSetCount?1:.5}}>Submit Workout</button><p style={{fontSize:13}}>Complete every set to submit your workout. Each saved set is already visible to your coaches.</p></div>
            </>}
          </>
        )}
      </div>
    </div>
  )
}

const pageStyle: React.CSSProperties = {
  padding: 16,
  backgroundColor: '#f3f5f8',
  minHeight: '100vh',
  color: '#14233c',
}

const shellStyle: React.CSSProperties = {
  maxWidth: 1280,
  margin: '0 auto',
}

const headerStyle: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'flex-start',
  gap: 16,
  flexWrap: 'wrap',
  marginBottom: 20,
}

const panelStyle: React.CSSProperties = {
  border: '1px solid #3f3f46',
  borderRadius: 12,
  padding: 14,
  marginBottom: 20,
  backgroundColor: '#ffffff',
}

const summaryBarStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
  gap: 8,
  marginBottom: 16,
}

const summaryItemStyle: React.CSSProperties = {
  border: '1px solid #3f3f46',
  borderRadius: 10,
  padding: 10,
  backgroundColor: '#ffffff',
  minWidth: 0,
}

const summaryLabelStyle: React.CSSProperties = {
  color: '#536278',
  fontSize: 11,
  marginBottom: 6,
  textTransform: 'uppercase',
  letterSpacing: 0.5,
}

const summaryValueStyle: React.CSSProperties = {
  color: '#14233c',
  fontSize: 14,
  fontWeight: 700,
  lineHeight: 1.2,
  wordBreak: 'break-word',
}

const exerciseCardStyle: React.CSSProperties = {
  border: '1px solid #52525b',
  borderRadius: 12,
  padding: 14,
  backgroundColor: '#ffffff',
}

const exerciseTitleStyle: React.CSSProperties = {
  fontSize: 20,
  fontWeight: 700,
  marginBottom: 12,
}

const setListStyle: React.CSSProperties = {
  display: 'grid',
  gap: 10,
}

const setCardStyle: React.CSSProperties = {
  border: '1px solid #3f3f46',
  borderRadius: 10,
  padding: 12,
  backgroundColor: '#ffffff',
}

const setHeaderStyle: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: 10,
  flexWrap: 'wrap',
  marginBottom: 8,
}

const setNumberStyle: React.CSSProperties = {
  fontWeight: 700,
  fontSize: 16,
}

const targetChipStyle: React.CSSProperties = {
  display: 'inline-block',
  padding: '6px 10px',
  borderRadius: 999,
  backgroundColor: '#ffffff',
  border: '1px solid #52525b',
  color: '#536278',
  fontSize: 13,
}

const targetWeightStyle: React.CSSProperties = {
  color: '#70551a',
  fontSize: 14,
  marginBottom: 10,
}

const mobileFieldStackStyle: React.CSSProperties = {
  display: 'grid',
  gap: 10,
}

const labelStyle: React.CSSProperties = {
  display: 'block',
  marginBottom: 6,
  color: '#536278',
  fontSize: 13,
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: 10,
  borderRadius: 10,
  border: '1px solid #52525b',
  backgroundColor: '#ffffff',
  color: '#14233c',
  boxSizing: 'border-box',
}

const submitBarStyle: React.CSSProperties = {
  marginTop: 12,
  marginBottom: 20,
}

const submitWorkoutButtonStyle: React.CSSProperties = {
  width: '100%',
  padding: '14px 16px',
  borderRadius: 12,
  border: '1px solid #166534',
  backgroundColor: '#d6a62c',
  color: '#14233c',
  cursor: 'pointer',
  fontWeight: 700,
  fontSize: 16,
}

const dashboardLinkStyle: React.CSSProperties = {
  padding: '10px 14px',
  borderRadius: 10,
  border: '1px solid #52525b',
  backgroundColor: '#ffffff',
  color: '#14233c',
  textDecoration: 'none',
}

const logoutButtonStyle: React.CSSProperties = {
  padding: '10px 14px',
  borderRadius: 10,
  border: '1px solid #991b1b',
  backgroundColor: '#ffffff',
  color: '#14233c',
  cursor: 'pointer',
}
