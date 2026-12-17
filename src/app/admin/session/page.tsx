'use client'

import { workoutBlockLabel, type WorkoutBlock } from '@/lib/workout-blocks'

import { measurementType } from '@/lib/exercise-measurement'
import { formatSetTarget } from '@/lib/workout-logging'

import React, { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../../lib/supabase'

type Athlete = {
  id: string
  first_name: string
  last_name: string
  grad_year: number | null
  positions: string[] | null
  team_level: string | null
}

type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'LATE' | ''

type Pod = {
  podName: string
  rackName: string
  players: Athlete[]
}

type DailyWorkoutSet = {
  setNumber: number
  targetReps: number
  percent: number | null
  useMax: boolean
  maxLift: string | null
}

type DailyWorkoutExercise = {
  name: string
  block?: WorkoutBlock
  mode?: string
  sets: DailyWorkoutSet[]
}

type DailyWorkout = {
  id: string
  workout_date: string
  team_level: string
  title: string
  workout_data: {
    exercises: DailyWorkoutExercise[]
  }
}

type LiveRoomSession = {
  id: string
  session_date: string
  team: string | null
  rack_count: number
  timer_seconds: number
  timer_running: boolean
  pods: Pod[]
  attendance_map: Record<string, AttendanceStatus>
  current_block: string | null
  workout_id: string | null
}

export default function SessionPage() {
  const today = new Date().toISOString().split('T')[0]

  const [players, setPlayers] = useState<Athlete[]>([])
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState('')

  const [liveSessionId, setLiveSessionId] = useState<string | null>(null)

  const [teamFilter, setTeamFilter] = useState('All')
  const [selectedDate, setSelectedDate] = useState(today)
  const [rackCount, setRackCount] = useState(6)

  const [pods, setPods] = useState<Pod[]>([])

  const [minutes, setMinutes] = useState(10)
  const [secondsLeft, setSecondsLeft] = useState(10 * 60)
  const [timerRunning, setTimerRunning] = useState(false)

  const [availableWorkouts, setAvailableWorkouts] = useState<DailyWorkout[]>([])
  const [selectedWorkoutId, setSelectedWorkoutId] = useState('')

  const [draggedPlayerId, setDraggedPlayerId] = useState<string | null>(null)

  useEffect(() => {
    initializePage()
  }, [])

  useEffect(() => {
    loadAvailableWorkouts(selectedDate, teamFilter)
  }, [selectedDate, teamFilter])

  useEffect(() => {
    if (!timerRunning || !liveSessionId) return

    const interval = setInterval(() => {
      setSecondsLeft((prev) => {
        const next = prev <= 1 ? 0 : prev - 1
        if (next === 0) setTimerRunning(false)
        return next
      })
    }, 1000)

    return () => clearInterval(interval)
  }, [timerRunning, liveSessionId])

  useEffect(() => {
    if (!liveSessionId || loading) return
    saveLiveSession()
  }, [
    liveSessionId,
    loading,
    selectedDate,
    teamFilter,
    rackCount,
    pods,
    secondsLeft,
    timerRunning,
    selectedWorkoutId,
  ])

  async function initializePage() {
    setLoading(true)
    await loadPlayers()
    await loadOrCreateLiveSession()
    setLoading(false)
  }

  async function loadPlayers() {
    const [athletesResult, playersResult] = await Promise.all([
      supabase
        .from('athletes')
        .select('id, first_name, last_name, grad_year, positions, team_level')
        .order('last_name', { ascending: true }),

      supabase
        .from('players')
        .select('id, first_name, last_name, grad_year, positions, team_level')
        .order('last_name', { ascending: true }),
    ])

    const athletesData = !athletesResult.error ? ((athletesResult.data as Athlete[]) || []) : []
    const playersData = !playersResult.error ? ((playersResult.data as Athlete[]) || []) : []

    const combined = [...athletesData, ...playersData]
    const uniqueMap = new Map<string, Athlete>()

    combined.forEach((player) => {
      const key = `${player.first_name}-${player.last_name}-${player.team_level || ''}`.toLowerCase()
      if (!uniqueMap.has(key)) {
        uniqueMap.set(key, player)
      }
    })

    const mergedPlayers = Array.from(uniqueMap.values()).sort((a, b) =>
      `${a.last_name} ${a.first_name}`.localeCompare(`${b.last_name} ${b.first_name}`)
    )

    if (athletesResult.error && playersResult.error) {
      console.error('athletes error:', athletesResult.error)
      console.error('players error:', playersResult.error)
      setMessage('Error loading roster from athletes and players tables.')
      setPlayers([])
      return
    }

    setPlayers(mergedPlayers)
  }

  async function refreshRoster() {
    await loadPlayers()
    setMessage('Roster refreshed from current player lists.')
  }

  async function loadOrCreateLiveSession() {
    const { data, error } = await supabase
      .from('live_room_sessions')
      .select('*')
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (error) { setMessage('Error loading session: '+error.message); return }
    if (data) {
      hydrateLiveSession(data as LiveRoomSession)
      return
    }

    const { data: inserted, error: insertError } = await supabase
      .from('live_room_sessions')
      .insert([
        {
          session_date: today,
          team: 'All',
          rack_count: 6,
          timer_seconds: 10 * 60,
          timer_running: false,
          pods: [],
          attendance_map: {},
          current_block: 'Main Lift',
          workout_id: null,
        },
      ])
      .select()
      .single()

    if (insertError) {
      console.error(insertError)
      setMessage(`Error creating live session: ${insertError.message}`)
      return
    }

    hydrateLiveSession(inserted as LiveRoomSession)
  }

  function hydrateLiveSession(session: LiveRoomSession) {
    const safeSeconds = Number.isFinite(session.timer_seconds) && session.timer_seconds >= 0 ? session.timer_seconds : 10 * 60
    const safeMinutes = Math.min(60, Math.max(1, Math.round(safeSeconds / 60)))

    setLiveSessionId(session.id)
    setSelectedDate(session.session_date || today)
    setTeamFilter(session.team || 'All')
    setRackCount(session.rack_count || 6)
    setSecondsLeft(safeSeconds)
    setMinutes(safeMinutes)
    setTimerRunning(session.timer_running || false)
    setPods((session.pods as Pod[]) || [])
    setSelectedWorkoutId(session.workout_id || '')
  }

  async function saveLiveSession() {
    if (!liveSessionId) return

    const { error } = await supabase
      .from('live_room_sessions')
      .update({
        session_date: selectedDate,
        team: teamFilter,
        rack_count: rackCount,
        timer_seconds: secondsLeft,
        timer_running: timerRunning,
        pods,
        workout_id: selectedWorkoutId || null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', liveSessionId)

    if (error) {
      console.error(error)
      setMessage('Error syncing session: '+error.message)
    }
  }

  async function loadAvailableWorkouts(dateValue: string, teamValue: string) {
    let query = supabase
      .from('daily_workouts')
      .select('*')
      .eq('workout_date', dateValue)
      .order('created_at', { ascending: false })

    if (teamValue !== 'All') {
      query = query.eq('team_level', teamValue)
    }

    const { data, error } = await query

    if (error) {
      console.error(error)
      setAvailableWorkouts([])
      return
    }

    setAvailableWorkouts((data as DailyWorkout[]) || [])
  }

  function clearSessionBoard() {
    if (!window.confirm('Clear rack assignments, selected workout and timer? Attendance records will not change.')) return
    setPods([])
    setTimerRunning(false)
    setSecondsLeft(minutes * 60)
    setSelectedWorkoutId('')
    setDraggedPlayerId(null)
    setMessage('Session board cleared.')
  }

  const teamOptions = Array.from(
    new Set(
      players
        .map((p) => (p.team_level ?? '').trim())
        .filter((value) => value !== '')
    )
  )

  const filteredPlayers = useMemo(() => {
    return players.filter((player) => {
      if (teamFilter === 'All') return true
      return (player.team_level || '').toLowerCase() === teamFilter.toLowerCase()
    })
  }, [players, teamFilter])

  const selectedWorkout = useMemo(() => {
    return availableWorkouts.find((w) => w.id === selectedWorkoutId) || null
  }, [availableWorkouts, selectedWorkoutId])

  const assignedPlayerIds = useMemo(() => {
    return new Set(
      pods.flatMap((pod) => pod.players.map((player) => player.id))
    )
  }, [pods])

  const unassignedPlayers = useMemo(() => filteredPlayers.filter(p => !assignedPlayerIds.has(p.id)),[filteredPlayers,assignedPlayerIds])
  const [rosterSearch,setRosterSearch] = useState('')
  const [participantIds,setParticipantIds] = useState<string[]|null>(null)
  const participants = filteredPlayers.filter(p=>participantIds===null||participantIds.includes(p.id))
  const visibleUnassigned = unassignedPlayers.filter(p=>(p.first_name+' '+p.last_name).toLowerCase().includes(rosterSearch.trim().toLowerCase()))

  function buildPods() {
    if (pods.some(p=>p.players.length) && !window.confirm('Rebuild racks and clear current assignments?')) return
    const numberOfPods = rackCount

    const newPods: Pod[] = Array.from({ length: numberOfPods }, (_, index) => ({
      podName: `Pod ${String.fromCharCode(65 + index)}`,
      rackName: `Rack ${index + 1}`,
      players: [],
    }))

    setPods(newPods)
    setMessage('Empty pods created. Drag players into pods or use auto assign.')
  }

  function autoAssignPods() {
    if (pods.length === 0) {
      setMessage('Create pods first.')
      return
    }

    const athletes: Athlete[] = [...participants]

    if (athletes.length === 0) {
      setMessage('Select at least one player for rack assignment.')
      return
    }

    if(pods.some(p=>p.players.length)&&!window.confirm('Replace existing rack assignments?')) return
    const clearedPods: Pod[] = pods.map((pod) => ({
      ...pod,
      players: [] as Athlete[],
    }))

    athletes.forEach((athlete, index) => {
      const podIndex = index % clearedPods.length
      const pod = clearedPods[podIndex]

      if (pod) {
        pod.players.push(athlete)
      }
    })

    setPods(clearedPods)
    setMessage('Players auto assigned to pods.')
  }

  function removePlayerFromPods(playerId: string) {
    setPods((prev) =>
      prev.map((pod) => ({
        ...pod,
        players: pod.players.filter((player) => player.id !== playerId),
      }))
    )
  }

  function assignPlayerToPod(playerId: string, podName: string) {
    const selectedAthlete = filteredPlayers.find((player) => player.id === playerId)
    if (!selectedAthlete) return

    setPods((prev) => {
      const cleaned = prev.map((pod) => ({
        ...pod,
        players: pod.players.filter((player) => player.id !== playerId),
      }))

      return cleaned.map((pod) =>
        pod.podName === podName
          ? { ...pod, players: [...pod.players, selectedAthlete] }
          : pod
      )
    })
  }

  function handleDragStart(playerId: string) {
    setDraggedPlayerId(playerId)
  }

  function handleDropOnPod(podName: string) {
    if (!draggedPlayerId) return
    assignPlayerToPod(draggedPlayerId, podName)
    setDraggedPlayerId(null)
  }

  function handleDropToUnassigned() {
    if (!draggedPlayerId) return
    removePlayerFromPods(draggedPlayerId)
    setDraggedPlayerId(null)
  }

  function rotatePods() {
    if (pods.length <= 1) {
      setMessage('Create at least 2 pods to rotate.')
      return
    }

    const rotated = pods.map((pod, index) => {
      const nextRackIndex = (index + 1) % pods.length
      return {
        ...pod,
        rackName: `Rack ${nextRackIndex + 1}`,
      }
    })

    const sorted = [...rotated].sort((a, b) => {
      const aNum = Number(a.rackName.replace('Rack ', ''))
      const bNum = Number(b.rackName.replace('Rack ', ''))
      return aNum - bNum
    })

    setPods(sorted)
    setSecondsLeft(minutes * 60)
    setTimerRunning(false)
    setMessage('Pods rotated and timer reset.')
  }

  function startTimer() {
    if (secondsLeft <= 0) {
      setSecondsLeft(minutes * 60)
    }
    setTimerRunning(true)
  }

  function pauseTimer() {
    setTimerRunning(false)
  }

  function resetTimer() {
    setTimerRunning(false)
    setSecondsLeft(minutes * 60)
  }

  function applyTimerMinutes(value: number) {
    const safeValue = Math.min(60, Math.max(1, value))
    setMinutes(safeValue)
    setSecondsLeft(safeValue * 60)
    setTimerRunning(false)
  }

  function adjustTimerMinutes(delta: number) {
    if (timerRunning) return
    const next = Math.min(60, Math.max(1, minutes + delta))
    setMinutes(next)
    setSecondsLeft(next * 60)
  }

  const formattedTime = `${String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:${String(
    secondsLeft % 60
  ).padStart(2, '0')}`

  if(loading) return <p>Loading lift session…</p>
  const chooseTeam=(team:string)=>{
    if(pods.some(p=>p.players.length)&&!window.confirm('Change team and clear current rack assignments?'))return
    setTeamFilter(team);setPods([]);setParticipantIds(null);setSelectedWorkoutId('')
  }
  const move=(id:string,target:string)=>target?assignPlayerToPod(id,target):removePlayerFromPods(id)
  function playerRow(player:Athlete,current:string){
    return <div className="ls-player" key={player.id} draggable onDragStart={e=>{e.dataTransfer.setData('text/plain',player.id);handleDragStart(player.id)}} onDragEnd={()=>setDraggedPlayerId(null)}>
      <span title={player.first_name+' '+player.last_name}>{player.first_name} {player.last_name}</span>
      <select aria-label={'Rack for '+player.first_name+' '+player.last_name} value={current} onChange={e=>move(player.id,e.target.value)}><option value="">Unassigned</option>{pods.map(p=><option key={p.podName} value={p.podName}>{p.rackName}</option>)}</select>
    </div>
  }
  return <main className="ls">
    <header className="ls-header"><div><small>EAGLE STRENGTH • TRAINING OPERATIONS</small><h1>Lift Session</h1><p>Control the room, workout and rack rotations from one screen.</p></div><div className="ls-actions"><a href="/admin/monitor">Live Monitor ↗</a><a className="ls-gold" href="/admin/session/tv" target="_blank" rel="noopener noreferrer">Open TV View ↗</a></div></header>
    {!liveSessionId&&<p role="alert">Session is not connected. Reload before using controls.</p>}
    {message&&<p role="status" className={message.startsWith('Error')?'ls-error':'ls-notice'}>{message}</p>}
    <fieldset disabled={!liveSessionId} className="ls-fieldset">
    <section className="ls-panel"><div className="ls-title"><h2>Session setup</h2><div className="ls-actions"><button onClick={refreshRoster}>Refresh roster</button><button onClick={clearSessionBoard}>Clear session</button></div></div>
      <div className="ls-setup"><label>Date<input type="date" value={selectedDate} onChange={e=>{if(e.target.value){setSelectedDate(e.target.value);setSelectedWorkoutId('')}}}/></label><label>Team<select value={teamFilter} onChange={e=>chooseTeam(e.target.value)}><option value="All">All Teams</option>{Array.from(new Set([...teamOptions,...(teamFilter==='All'?[]:[teamFilter])])).map(t=><option key={t}>{t}</option>)}</select></label><label>Racks in use<select value={rackCount} onChange={e=>setRackCount(Number(e.target.value))}>{Array.from({length:12},(_,i)=>i+1).map(n=><option key={n} value={n}>{n}</option>)}</select></label><label>Workout<select value={selectedWorkoutId} onChange={e=>setSelectedWorkoutId(e.target.value)}><option value="">Select saved workout</option>{availableWorkouts.map(w=><option key={w.id} value={w.id}>{w.title} • {w.team_level}</option>)}</select></label></div>
      <div className="ls-summary"><span><strong>{filteredPlayers.length}</strong> roster</span><span><strong>{pods.length}</strong> racks built</span><span><strong>{filteredPlayers.filter(p=>assignedPlayerIds.has(p.id)).length}</strong> assigned</span><span><strong>{unassignedPlayers.length}</strong> unassigned</span></div>
    </section>
    <div className="ls-top">
      <section className="ls-panel"><div className="ls-title"><h2>Interval timer</h2><small>{secondsLeft===0?'Interval finished':timerRunning?'Running':'Paused'}</small></div><div className="ls-timer"><strong>{formattedTime}</strong><div className="ls-actions"><button className="ls-gold" disabled={timerRunning} onClick={startTimer}>Start</button><button disabled={!timerRunning} onClick={pauseTimer}>Pause</button><button onClick={resetTimer}>Reset</button></div></div><div className="ls-actions ls-presets">{[5,10,15,20].map(n=><button key={n} disabled={timerRunning} aria-pressed={minutes===n} onClick={()=>applyTimerMinutes(n)}>{n}m</button>)}<label className="ls-inline">Minutes <input type="number" min={1} max={60} value={minutes} disabled={timerRunning} onChange={e=>{const n=Number(e.target.value);if(Number.isInteger(n)&&n>=1&&n<=60)applyTimerMinutes(n)}}/></label><button disabled={timerRunning||minutes<=1} onClick={()=>adjustTimerMinutes(-1)}>−1</button><button disabled={timerRunning||minutes>=60} onClick={()=>adjustTimerMinutes(1)}>+1</button><button className="ls-gold" onClick={rotatePods}>Rotate racks</button></div></section>
      <section className="ls-panel"><div className="ls-title"><h2>Workout overview</h2>{selectedWorkout&&<small>{selectedWorkout.workout_data?.exercises?.length||0} exercises</small>}</div>{!selectedWorkout?<p className="ls-muted">Select a workout above to display its exercises.</p>:<><h3>{selectedWorkout.title}</h3><div className="ls-workout">{selectedWorkout.workout_data?.exercises?.map((ex,i)=><div key={i}><strong>{ex.name}</strong>{ex.block&&<small>{workoutBlockLabel(ex.block)}</small>}<span>{(ex.sets||[]).map(set=>formatSetTarget(set, measurementType(ex.mode))).join(' · ')}</span></div>)}</div></>}</section>
    </div>
    <section className="ls-panel"><div className="ls-title"><h2>Rack board</h2><div className="ls-actions"><button onClick={buildPods}>Build {rackCount} racks</button><button className="ls-gold" onClick={autoAssignPods} disabled={!pods.length}>Auto assign</button></div></div><p className="ls-muted">Drag athletes between racks or use the rack dropdown. No attendance marking required.</p>
    {pods.length!==rackCount&&pods.length>0&&<p className="ls-muted">Rack count changed. Build racks to apply the new count.</p>}
    <details className="ls-participants"><summary>Choose players for auto assignment ({participants.length} selected)</summary><div className="ls-actions"><button onClick={()=>setParticipantIds(null)}>Select all</button><button onClick={()=>setParticipantIds([])}>Clear selection</button></div><div className="ls-checks">{filteredPlayers.map(p=><label key={p.id}><input type="checkbox" checked={participantIds===null||participantIds.includes(p.id)} onChange={e=>{const ids=participantIds??filteredPlayers.map(x=>x.id);setParticipantIds(e.target.checked?[...ids,p.id]:ids.filter(id=>id!==p.id))}}/>{p.first_name} {p.last_name}</label>)}</div></details>
    <div className="ls-board"><aside className="ls-unassigned" onDragOver={e=>e.preventDefault()} onDrop={handleDropToUnassigned}><h3>Unassigned ({unassignedPlayers.length})</h3><input aria-label="Search unassigned players" placeholder="Find player…" value={rosterSearch} onChange={e=>setRosterSearch(e.target.value)}/><div className="ls-roster">{visibleUnassigned.map(p=>playerRow(p,''))}{!visibleUnassigned.length&&<p className="ls-muted">No matching players.</p>}</div></aside><div className="ls-racks">{!pods.length&&<p className="ls-muted">Build racks to begin assigning players.</p>}{pods.map(p=><section key={p.podName} className="ls-rack" onDragOver={e=>e.preventDefault()} onDrop={()=>handleDropOnPod(p.podName)}><div className="ls-rack-title"><strong>{p.rackName}</strong><small>{p.podName} · {p.players.length}</small></div>{p.players.map(x=>playerRow(x,p.podName))}{!p.players.length&&<p className="ls-muted">Drop players here</p>}</section>)}</div></div></section>
    </fieldset>
    <style jsx global>{`
      .ls{background:#f3f5f8;color:#14233c;padding:clamp(10px,2vw,24px);border-radius:10px;font-family:Arial,sans-serif;font-size:14px}.ls *{box-sizing:border-box}.ls h1{font-size:26px;margin:4px 0}.ls h2{font-size:17px;margin:0}.ls h3{font-size:14px;margin:8px 0}.ls-header{background:#10233f;color:white;border-bottom:3px solid #eab83e;border-radius:8px;padding:16px 20px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px}.ls-header small{color:#eab83e;font-size:10px;font-weight:800;letter-spacing:1px}.ls-header p{margin:4px 0;color:#dbe5f0;font-size:13px}.ls-fieldset{border:0;padding:0;margin:0;min-width:0}.ls-panel{background:white;border:1px solid #dbe1e9;border-radius:8px;padding:13px;margin-top:12px;min-width:0}.ls-title,.ls-actions{display:flex;align-items:center;gap:7px;flex-wrap:wrap}.ls-title{justify-content:space-between;margin-bottom:10px}.ls button,.ls-actions a{font:inherit;font-size:12px;font-weight:700;cursor:pointer;background:white;color:#14233c;border:1px solid #cbd5e1;border-radius:5px;padding:7px 10px;text-decoration:none}.ls button:disabled{opacity:.45;cursor:default}.ls .ls-gold,.ls button[aria-pressed=true]{background:#eab83e;border-color:#d6a62c;color:#10233f}.ls input:not([type=checkbox]),.ls select{font:inherit;font-size:13px;background:white;color:#14233c;border:1px solid #cbd5e1;border-radius:5px;padding:7px;min-width:0;width:100%}.ls label{font-size:12px;font-weight:700;display:block}.ls label input,.ls label select{margin-top:4px}.ls-setup{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,155px),1fr));gap:10px}.ls-summary{display:flex;gap:18px;flex-wrap:wrap;margin-top:12px;color:#536278;font-size:12px}.ls-summary strong{color:#10233f;font-size:16px}.ls-top{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,380px),1fr));gap:12px}.ls-timer{display:flex;align-items:center;gap:12px;flex-wrap:wrap;justify-content:space-between;background:#10233f;color:white;border-radius:6px;padding:10px 12px}.ls-timer strong{font-size:38px;line-height:1;font-variant-numeric:tabular-nums}.ls-presets{margin-top:9px}.ls-inline{display:flex!important;align-items:center;gap:5px}.ls-inline input{width:62px!important;margin:0!important}.ls-workout{max-height:190px;overflow:auto}.ls-workout>div{display:flex;justify-content:space-between;gap:10px;padding:6px 0;border-bottom:1px solid #e2e8f0;font-size:12px}.ls-workout span{color:#536278;text-align:right}.ls-muted{font-size:12px;color:#536278;margin:7px 0}.ls-board{display:grid;grid-template-columns:minmax(200px,260px) minmax(0,1fr);gap:12px;align-items:start}.ls-unassigned,.ls-rack{background:#f8fafc;border:1px solid #dbe1e9;border-radius:6px;padding:8px;min-width:0}.ls-roster{max-height:380px;overflow:auto;margin-top:6px}.ls-racks{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,205px),1fr));gap:8px}.ls-rack-title{display:flex;justify-content:space-between;align-items:center;background:#10233f;color:white;padding:7px;border-radius:4px;margin-bottom:5px}.ls-rack-title small{color:#eab83e;font-size:11px}.ls-player{display:flex;justify-content:space-between;align-items:center;gap:5px;padding:5px 0;border-bottom:1px solid #e2e8f0;cursor:grab;font-size:12px}.ls-player span{overflow-wrap:anywhere;min-width:0}.ls-player select{width:95px;flex-shrink:0;font-size:11px;padding:3px}.ls-participants{margin:10px 0;border:1px solid #e2e8f0;border-radius:5px;padding:8px;font-size:12px}.ls-participants summary{cursor:pointer;font-weight:700}.ls-checks{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:5px;max-height:180px;overflow:auto;margin-top:8px}.ls-checks label{display:flex;align-items:center;gap:5px}.ls-error{color:#991b1b}.ls-notice{color:#166534}.ls :focus-visible{outline:2px solid #b88b13;outline-offset:2px}@media(max-width:700px){.ls-board{grid-template-columns:1fr}.ls-roster{max-height:210px}}
    `}</style>
  </main>
}

