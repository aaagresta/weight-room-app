'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '../../../lib/supabase'
import { safeExerciseVideoUrl } from '@/lib/exercise-video'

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

type PlayerWorkoutLog = {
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
    Record<string, { weight: string; notes: string; reps: string }>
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

    const { data: workoutData, error: workoutError } = await supabase
      .from('daily_workouts')
      .select('*')
      .eq('workout_date', today)
      .eq('team_level', athleteData.team_level || '')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (workoutError) {
      setMessage(`Could not load today’s workout: ${workoutError.message}`)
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
        .eq('workout_date', today)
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
    const firstIncomplete = (workoutData.workout_data?.exercises || []).flatMap((ex: WorkoutExercise) => ex.sets.map(set => ({exercise: ex.name, set}))).findIndex(({exercise,set}: {exercise: string;set: WorkoutSet}) => !savedLogs.some(l => l.exercise === exercise && l.set_number === set.setNumber && l.weight !== null && l.reps_completed !== null))
    setActiveIndex(firstIncomplete < 0 ? 0 : firstIncomplete)
    if (completionResult.error) setMessage('Error loading final submission status: ' + completionResult.error.message)

    const nextFormState: Record<string, { weight: string; notes: string; reps: string }> = {}

    savedLogs.forEach((log) => {
      const key = `${log.exercise}__${log.set_number}`
      nextFormState[key] = {
        weight: log.weight?.toString() || '',
        notes: log.notes || '',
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
    field: 'weight' | 'notes' | 'reps',
    value: string
  ) {
    const key = getSetKey(exerciseName, setNumber)

    setFormState((prev) => ({
      ...prev,
      [key]: {
        weight: prev[key]?.weight || '',
        notes: prev[key]?.notes || '',
        reps: prev[key]?.reps || '',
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

  const orderedSets = useMemo(() => (workout?.workout_data?.exercises || []).flatMap(ex => ex.sets.map(set => ({ exercise: ex.name, set, videoUrl: safeExerciseVideoUrl(ex.videoUrl) }))), [workout])
  const completedKeys = useMemo(() => new Set(logs.filter(l => l.weight !== null && l.reps_completed !== null).map(l => getSetKey(l.exercise,l.set_number))), [logs])
  const totalSetCount = orderedSets.length
  const completedSetCount = orderedSets.filter(({exercise,set}) => completedKeys.has(getSetKey(exercise,set.setNumber))).length

  async function saveSet(exercise: string, set: WorkoutSet) {
    if (!athlete || !workout || savingRef.current || completedAt) return
    const key = getSetKey(exercise,set.setNumber)
    const current = formState[key] || {weight:'',notes:'',reps:''}
    const target = set.useMax ? calculateTargetWeight(set.percent,set.maxLift) : null
    const weight = current.weight.trim() === '' ? target : Number(current.weight)
    const reps = current.reps.trim() === '' ? set.targetReps : Number(current.reps)
    if (weight === null || !Number.isFinite(weight) || weight < 0 || !Number.isInteger(reps) || reps < 0) {
      setMessage('Error: enter a valid weight and rep count. Use 0 for bodyweight or zero completed reps.')
      return
    }
    savingRef.current = true
    setSubmitting(true)
    setMessage('')
    try {
      const {data,error} = await supabase.from('player_workout_logs').upsert({
        athlete_id:athlete.id,workout_id:workout.id,workout_date:workout.workout_date,
        exercise,set_number:set.setNumber,target_reps:set.targetReps,reps_completed:reps,
        weight,notes:current.notes.trim() || null
      },{onConflict:'athlete_id,workout_id,exercise,set_number'}).select('*').single()
      if (error || !data) throw new Error(error?.message || 'No saved set returned')
      const nextLogs = [...logs.filter(l => getSetKey(l.exercise,l.set_number) !== key),data as PlayerWorkoutLog]
      setLogs(nextLogs)
      setFormState(prev => ({...prev,[key]:{weight:String(weight),reps:String(reps),notes:current.notes}}))
      const saved = new Set(nextLogs.filter(l => l.weight !== null && l.reps_completed !== null).map(l => getSetKey(l.exercise,l.set_number)))
      const nextIndex = orderedSets.findIndex(({exercise,set},i) => i > activeIndex && !saved.has(getSetKey(exercise,set.setNumber)))
      const firstIncomplete = orderedSets.findIndex(({exercise,set}) => !saved.has(getSetKey(exercise,set.setNumber)))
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
              There is no workout assigned for your team today.
            </p>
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
                const {exercise,set,videoUrl} = orderedSets[activeIndex]
                const key = getSetKey(exercise,set.setNumber)
                const current = formState[key] || {weight:'',notes:'',reps:''}
                const target = set.useMax ? calculateTargetWeight(set.percent,set.maxLift) : null
                return <div style={panelStyle}>
                  <p style={summaryLabelStyle}>Set {activeIndex+1} of {totalSetCount} · {completedKeys.has(key) ? 'Saved' : 'Not yet logged'}</p>
                  <h2 style={exerciseTitleStyle}>{exercise}</h2>
                  {videoUrl && <a href={videoUrl} target="_blank" rel="noopener noreferrer" style={{...dashboardLinkStyle,display:'inline-block',backgroundColor:'#10233f',color:'#ffffff',fontWeight:700,marginBottom:8}}>▶ Watch Demonstration ↗</a>}
                  <p>Set {set.setNumber} · {set.targetReps} reps{set.useMax && set.percent !== null ? ' @ '+set.percent+'%' : ''}</p>
                  {target !== null && <p style={targetWeightStyle}>Target weight: {target} lbs</p>}
                  <div style={mobileFieldStackStyle}>
                    <label style={labelStyle}>Weight (lbs)<input type="number" inputMode="decimal" min="0" step="any" disabled={submitting} value={current.weight} placeholder={target === null ? 'Enter weight' : String(target)} onChange={e=>updateSetField(exercise,set.setNumber,'weight',e.target.value)} style={inputStyle}/></label>
                    <label style={labelStyle}>Reps completed<input type="number" inputMode="numeric" min="0" step="1" disabled={submitting} value={current.reps} placeholder={String(set.targetReps)} onChange={e=>updateSetField(exercise,set.setNumber,'reps',e.target.value)} style={inputStyle}/></label>
                    <label style={labelStyle}>Notes (optional)<input disabled={submitting} value={current.notes} onChange={e=>updateSetField(exercise,set.setNumber,'notes',e.target.value)} style={inputStyle}/></label>
                    <button disabled={submitting} onClick={()=>saveSet(exercise,set)} style={submitWorkoutButtonStyle}>{submitting ? 'Saving…' : completedKeys.has(key) ? 'Update set & continue' : 'Complete set & continue'}</button>
                  </div>
                  <div style={{display:'flex',justifyContent:'space-between',marginTop:16,gap:8}}>
                    <button style={dashboardLinkStyle} disabled={submitting || activeIndex===0} onClick={()=>setActiveIndex(i=>i-1)}>Previous set</button>
                    <button style={dashboardLinkStyle} disabled={submitting || activeIndex>=totalSetCount-1} onClick={()=>setActiveIndex(i=>i+1)}>Next set</button>
                  </div>
                </div>
              })()}
              <div style={panelStyle}><h2>Workout checklist</h2>{orderedSets.map(({exercise,set},i)=><button key={i} disabled={submitting} onClick={()=>setActiveIndex(i)} style={{...dashboardLinkStyle,display:'block',width:'100%',textAlign:'left',marginBottom:8,borderColor:i===activeIndex?'#d6a62c':'#cbd5e1'}}>{completedKeys.has(getSetKey(exercise,set.setNumber))?'✓':'○'} {exercise} · Set {set.setNumber}</button>)}</div>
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