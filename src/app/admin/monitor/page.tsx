'use client'

import { formatLoggedSet, type WorkoutMeasurements, isLoggedSet, measurementUnit } from '@/lib/workout-logging'
import { measurementType, type MeasurementType } from '@/lib/exercise-measurement'

import React, { useEffect, useMemo, useState } from 'react'
import { WorkoutActivity } from './workout-activity'
import { supabase } from '../../../lib/supabase'

type Athlete = {
  id: string
  first_name: string
  last_name: string
  team_level: string | null
}

type DailyWorkout = {
  id: string
  workout_date: string
  team_level: string
  title: string
  workout_data: {
    exercises: {
      name: string
      mode?: MeasurementType
      sets: {
        setNumber: number
        targetReps: number
      }[]
    }[]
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
  created_at?: string
}

export default function AdminMonitorPage() {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())

  const [selectedDate, setSelectedDate] = useState(today)
  const [teamFilter, setTeamFilter] = useState('Varsity')

  const [players, setPlayers] = useState<Athlete[]>([])
  const [workout, setWorkout] = useState<DailyWorkout | null>(null)
  const [logs, setLogs] = useState<PlayerWorkoutLog[]>([])
  const [submittedIds, setSubmittedIds] = useState<string[]>([])
  const [completionAvailable, setCompletionAvailable] = useState(false)
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState('')

  useEffect(() => {
    loadMonitorData()
  }, [selectedDate, teamFilter])

  useEffect(() => {
    const interval = setInterval(() => {
      loadMonitorData(false)
    }, 5000)

    return () => clearInterval(interval)
  }, [selectedDate, teamFilter])

  async function loadMonitorData(showLoading = true) {
    if (showLoading) setLoading(true)
    setMessage('')
    if (showLoading) { setSubmittedIds([]); setCompletionAvailable(false) }

    const [playersResult, workoutResult] = await Promise.all([
      supabase
        .from('athletes')
        .select('id, first_name, last_name, team_level')
        .eq('team_level', teamFilter)
        .order('last_name', { ascending: true }),

      supabase
        .from('daily_workouts')
        .select('*')
        .eq('workout_date', selectedDate)
        .eq('team_level', teamFilter)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ])

    if (playersResult.error) {
      console.error(playersResult.error)
      setMessage(`Error loading players: ${playersResult.error.message}`)
      setPlayers([])
      if (showLoading) setLoading(false)
      return
    }

    setPlayers((playersResult.data as Athlete[]) || [])

    if (workoutResult.error) {
      console.error(workoutResult.error)
      setMessage(`Error loading workout: ${workoutResult.error.message}`)
      setWorkout(null)
      setLogs([])
      if (showLoading) setLoading(false)
      return
    }

    const foundWorkout = (workoutResult.data as DailyWorkout | null) || null
    setWorkout(foundWorkout)

    if (!foundWorkout) {
      setLogs([])
      if (showLoading) setLoading(false)
      return
    }

    const { data: logsData, error: logsError } = await supabase
      .from('player_workout_logs')
      .select('*')
      .eq('workout_date', selectedDate)
      .eq('workout_id', foundWorkout.id)
      .order('created_at', { ascending: false })

    if (logsError) {
      console.error(logsError)
      setMessage(`Error loading logs: ${logsError.message}`)
      setLogs([])
      if (showLoading) setLoading(false)
      return
    }

    setLogs((logsData as PlayerWorkoutLog[]) || [])
    const completionResult = await supabase.from('player_workout_completions').select('athlete_id').eq('workout_id', foundWorkout.id)
    setSubmittedIds((completionResult.data || []).map(row => String(row.athlete_id)))
    setCompletionAvailable(!completionResult.error)
    if (completionResult.error) setMessage('Final submission status unavailable. Individual set progress is still shown.')

    if (showLoading) setLoading(false)
  }

  const totalAssignedSets = useMemo(() => {
    if (!workout?.workout_data?.exercises) return 0
    return workout.workout_data.exercises.reduce((sum, ex) => sum + ex.sets.length, 0)
  }, [workout])

  const playerCards = useMemo(() => {
    return players.map((player) => {
      const playerLogs = logs.filter((log) => log.athlete_id === player.id)

      const uniqueCompletedSets = new Set(
        playerLogs.filter(log => workout?.workout_data?.exercises?.some(ex => ex.name === log.exercise && isLoggedSet(log, measurementType(ex.mode)) && ex.sets.some(set => set.setNumber === log.set_number))).map((log) => `${log.exercise}__${log.set_number}`)
      )

      const latestEntries = playerLogs.slice(0, 5)

      const completionPercent =
        totalAssignedSets > 0
          ? Math.round((uniqueCompletedSets.size / totalAssignedSets) * 100)
          : 0

      return {
        player,
        playerLogs,
        completedSets: uniqueCompletedSets.size,
        completionPercent,
        latestEntries,
        hasStarted: uniqueCompletedSets.size > 0,
        submitted: submittedIds.includes(player.id),
      }
    })
  }, [players, logs, totalAssignedSets, workout, submittedIds])

  const startedCount = playerCards.filter((card) => card.hasStarted).length
  const completedCount = playerCards.filter(card => card.submitted).length
  const awaitingCount = playerCards.filter(card => !card.submitted && totalAssignedSets > 0 && card.completedSets >= totalAssignedSets).length

  return (
    <div style={{ padding: 'clamp(12px, 2vw, 24px)', backgroundColor: '#f3f5f8', minHeight: '100vh', color: '#14233c' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 16,
          flexWrap: 'wrap',
          marginBottom: 20,
        }}
      >
        <div>
          <h1 style={{ marginBottom: 8 }}>Coach Live Workout Monitor</h1>
          <p style={{ color: '#536278', margin: 0 }}>
            Track saved sets and final workout submissions. Refreshes every five seconds.
          </p>
        </div>

        <a
          href="/admin"
          style={{
            padding: '10px 14px',
            borderRadius: 10,
            border: '1px solid #52525b',
            backgroundColor: '#ffffff',
            color: '#14233c',
            textDecoration: 'none',
          }}
        >
          Back to Admin
        </a>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 145px), 1fr))',
          gap: 12,
          marginBottom: 20,
        }}
      >
        <StatCard label="Team" value={teamFilter} />
        <StatCard label="Players" value={String(players.length)} />
        <StatCard label="Started" value={String(startedCount)} />
        <StatCard label="Submitted" value={completionAvailable ? String(completedCount) : "—"} />
        <StatCard label="All sets logged, awaiting submission" value={completionAvailable ? String(awaitingCount) : "—"} />
        <StatCard label="Assigned Sets" value={String(totalAssignedSets)} />
      </div>

      <div style={panelStyle}>
        <h2 style={{ marginTop: 0 }}>Monitor Controls</h2>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 145px), 1fr))',
            gap: 12,
            marginBottom: 12,
          }}
        >
          <div>
            <label style={labelStyle}>Date</label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              style={inputStyle}
            />
          </div>

          <div>
            <label style={labelStyle}>Team</label>
            <select
              value={teamFilter}
              onChange={(e) => setTeamFilter(e.target.value)}
              style={inputStyle}
            >
              <option value="Varsity">Varsity</option>
              <option value="JV">JV</option>
              <option value="Freshman">Freshman</option>
            </select>
          </div>
        </div>

        <button onClick={() => loadMonitorData()} style={buttonStyle}>
          Refresh Now
        </button>

        {message && (
          <p style={{ marginTop: 12, color: '#a61b1b' }}>
            {message}
          </p>
        )}
      </div>

      <div style={panelStyle}>
        <h2 style={{ marginTop: 0 }}>Today’s Workout</h2>

        {loading && <p>Loading...</p>}

        {!loading && !workout && (
          <p style={{ color: '#536278' }}>
            No workout assigned for {teamFilter} on {selectedDate}.
          </p>
        )}

        {!loading && workout && (
          <>
            <div style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 22, fontWeight: 700 }}>{workout.title}</div>
              <div style={{ color: '#536278' }}>
                {workout.team_level} • {workout.workout_date}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: 8 }}>
              {workout.workout_data?.exercises?.map((exercise, index) => (
                <div key={index} style={exercisePreviewStyle}>
                  <div style={{ fontWeight: 700 }}>{exercise.name}</div>
                  <div style={{ color: '#536278' }}>
                    {exercise.sets.map((set) => set.targetReps).join(' / ')} {measurementUnit(measurementType(exercise.mode))}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      <div style={panelStyle}>
        <WorkoutActivity date={selectedDate} players={players} />
      </div>

      <div style={panelStyle}>
        <h2 style={{ marginTop: 0 }}>Player Progress</h2>

        {!loading && playerCards.length === 0 && (
          <p style={{ color: '#536278' }}>No players found.</p>
        )}

        {!loading && playerCards.length > 0 && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 235px), 1fr))', alignItems: 'start', gap: 10 }}>
            {playerCards.map((card) => (
              <div key={card.player.id} style={playerCardStyle}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: 16,
                    flexWrap: 'wrap',
                    marginBottom: 12,
                  }}
                >
                  <div>
                    <div style={{ fontSize: 16, fontWeight: 700 }}>
                      {card.player.first_name} {card.player.last_name}
                    </div>
                    <div style={{ color: '#536278' }}>
                      {card.player.team_level || 'No team'}
                    </div>
                  </div>

                  <div
                    style={{
                      padding: '4px 8px',
                      fontSize: 11,
                      borderRadius: 999,
                      backgroundColor: card.submitted ? '#dcfce7' : card.hasStarted ? '#fef3c7' : '#e2e8f0',
                      color: '#14233c',
                      fontWeight: 700,
                    }}
                  >
                    {!workout ? 'No workout' : card.submitted ? 'Submitted' : totalAssignedSets > 0 && card.completedSets >= totalAssignedSets ? (completionAvailable ? 'Awaiting submission' : 'All sets logged') : card.hasStarted ? 'In progress' : 'Not started'}
                  </div>
                </div>

                <div style={{display:'flex',justifyContent:'space-between',gap:8,fontSize:13,marginBottom:6}}><strong>{card.completedSets}/{totalAssignedSets} sets</strong><strong>{card.completionPercent}%</strong></div>
                <progress aria-label="Completed sets" value={card.completedSets} max={totalAssignedSets || 1} style={{width:'100%',height:10,accentColor:'#d6a62c'}} />
                <details style={{marginTop:8,fontSize:13}}>
                  <summary style={{cursor:'pointer',fontWeight:700,padding:'6px 0'}}>Latest entries ({card.playerLogs.length})</summary>
                  {card.latestEntries.length === 0 ? <p style={{color:'#536278'}}>No lift entries yet.</p> : card.latestEntries.map(log => <div key={log.id} style={{...entryRowStyle,padding:6,fontSize:12}}><strong>{log.exercise} · Set {log.set_number}</strong><span>{formatLoggedSet(log)}</span></div>)}
                </details>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div style={statCardStyle}>
      <div style={statLabelStyle}>{label}</div>
      <div style={statValueStyle}>{value}</div>
    </div>
  )
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div style={miniStatStyle}>
      <div style={{ color: '#536278', fontSize: 12, marginBottom: 4 }}>{label}</div>
      <div style={{ fontWeight: 700 }}>{value}</div>
    </div>
  )
}

const panelStyle: React.CSSProperties = {
  border: '1px solid #3f3f46',
  borderRadius: 12,
  padding: 16,
  marginBottom: 20,
  backgroundColor: '#ffffff',
}

const statCardStyle: React.CSSProperties = {
  border: '1px solid #52525b',
  borderRadius: 9,
  padding: 12,
  backgroundColor: '#ffffff',
}

const statLabelStyle: React.CSSProperties = {
  color: '#536278',
  fontSize: 14,
  marginBottom: 8,
}

const statValueStyle: React.CSSProperties = {
  color: '#14233c',
  fontSize: 24,
  fontWeight: 700,
}

const miniStatStyle: React.CSSProperties = {
  border: '1px solid #52525b',
  borderRadius: 10,
  padding: 12,
  backgroundColor: '#ffffff',
}

const playerCardStyle: React.CSSProperties = {
  border: '1px solid #52525b',
  borderRadius: 12,
  padding: 16,
  backgroundColor: '#ffffff',
}

const exercisePreviewStyle: React.CSSProperties = {
  border: '1px solid #3f3f46',
  borderRadius: 10,
  padding: 12,
  backgroundColor: '#ffffff',
}

const entryRowStyle: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  gap: 12,
  flexWrap: 'wrap',
  border: '1px solid #3f3f46',
  borderRadius: 10,
  padding: 10,
  backgroundColor: '#ffffff',
}

const labelStyle: React.CSSProperties = {
  display: 'block',
  marginBottom: 6,
  color: '#536278',
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: 12,
  borderRadius: 10,
  border: '1px solid #52525b',
  backgroundColor: '#ffffff',
  color: '#14233c',
}

const buttonStyle: React.CSSProperties = {
  padding: '12px 16px',
  borderRadius: 10,
  border: '1px solid #52525b',
  backgroundColor: '#ffffff',
  color: '#14233c',
  cursor: 'pointer',
}