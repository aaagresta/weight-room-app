import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { formatLoggedSet, type WorkoutMeasurements } from '@/lib/workout-logging'

type Player = { id: string; first_name: string; last_name: string }
type Entry = WorkoutMeasurements & {
  id: string
  athlete_id: string
  workout_id: string | null
  workout_name: string | null
  exercise: string
  set_number: number
}
type Activity = {
  player: Player
  title: string
  entries: Entry[]
  submitted: boolean
}

const trainingDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
})

export function WorkoutActivity({ date, players }: { date: string; players: Player[] }) {
  const [activity, setActivity] = useState<Activity[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const playerIds = players.map(player => player.id).join(',')

  useEffect(() => {
    let cancelled = false
    const ids = playerIds ? playerIds.split(',') : []
    setActivity([])
    setError('')
    setLoading(Boolean(date && ids.length))
    if (!date || !ids.length) return

    async function load() {
      const start = new Date(date + 'T00:00:00Z')
      const end = new Date(start)
      end.setUTCDate(end.getUTCDate() + 2)
      const [logs, completions] = await Promise.all([
        supabase.from('player_workout_logs').select('id,athlete_id,workout_id,workout_name,exercise,set_number,measurement_type,weight,reps_completed,seconds_completed,distance_completed')
          .eq('session_date', date).in('athlete_id', ids).order('created_at', { ascending: false }),
        supabase.from('player_workout_completions').select('athlete_id,workout_id,completed_at,daily_workouts(title)')
          .gte('completed_at', start.toISOString()).lt('completed_at', end.toISOString()).in('athlete_id', ids),
      ])
      if (cancelled) return
      setLoading(false)
      if (logs.error || completions.error) {
        setError(logs.error?.message ?? completions.error?.message ?? 'Could not load activity.')
        return
      }

      const byId = new Map(players.map(player => [player.id, player]))
      const groups = new Map<string, Activity>()
      for (const entry of (logs.data ?? []) as Entry[]) {
        const player = byId.get(entry.athlete_id)
        if (!player) continue
        const key = `${entry.athlete_id}:${entry.workout_id ?? entry.workout_name ?? 'legacy'}`
        const group = groups.get(key) ?? { player, title: entry.workout_name ?? 'Workout', entries: [], submitted: false }
        group.entries.push(entry)
        groups.set(key, group)
      }
      for (const row of completions.data ?? []) {
        if (trainingDate.format(new Date(row.completed_at)) !== date) continue
        const player = byId.get(row.athlete_id)
        if (!player) continue
        const key = `${row.athlete_id}:${row.workout_id}`
        const workout = row.daily_workouts as unknown as { title: string } | null
        const group = groups.get(key) ?? { player, title: workout?.title ?? 'Workout', entries: [], submitted: false }
        group.submitted = true
        groups.set(key, group)
      }
      setError('')
      setActivity([...groups.values()])
    }

    void load()
    const timer = window.setInterval(load, 5000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  // Player IDs change when the roster scope changes. The monitor refreshes roster objects every five seconds.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, playerIds])

  return <section aria-label="Workout activity">
    <h2 style={{ marginTop: 0 }}>Workout activity on {date}</h2>
    {loading ? <p>Loading activity…</p> : error ? <p role="alert">Could not load workout activity. {error}</p>
      : activity.length === 0 ? <p>No sets logged or workouts submitted on this date.</p>
        : activity.map(group => <details key={group.entries[0]?.id ?? group.player.id + group.title} style={{ padding: '8px 0' }}>
          <summary style={{ cursor: 'pointer' }}>
            <strong>{group.player.first_name} {group.player.last_name}</strong>
            {' · '}{group.title}{' · '}{group.submitted ? 'Submitted' : 'Sets logged'}
            {group.entries.length > 0 && ` · ${group.entries.length} sets logged this day`}
          </summary>
          <p><a href={`/admin/players/${group.player.id}`}>View player history</a></p>
          {group.entries.map(entry => <div key={entry.id}>
            {entry.exercise} · Set {entry.set_number} · {formatLoggedSet(entry)}
          </div>)}
        </details>)}
  </section>
}
