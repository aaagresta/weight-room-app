'use client'

import { formatLoggedSet, type WorkoutMeasurements, measurementTotals } from '@/lib/workout-logging'

import { useEffect, useMemo, useState } from 'react'
import { useParams, usePathname, useRouter } from 'next/navigation'
import Image from 'next/image'
import { supabase } from '../../../../lib/supabase'

type Athlete = {
  id: string
  first_name: string
  last_name: string
  team_level: string | null
  profile_image_path: string | null
  grad_year: number | null
  positions: string[] | null
  tags: string[] | null
  height: string | null
  weight: number | null
  forty_yard_dash: number | null
  pro_shuttle: number | null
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

type AttendanceLog = {
  id: string
  athlete_id: string
  attendance_date: string
  status: 'PRESENT' | 'ABSENT' | 'LATE'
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


type MaxSubmission = {
  id: string
  athlete_id: string
  lift_name: string
  submitted_weight: number
  tested_on: string | null
  notes: string | null
  status: string
  created_at?: string
}

function formatTime(value: number | null | undefined) {
  if (value === null || value === undefined) return '—'
  return Number(value).toFixed(2)
}

export default function Page() {
  const router = useRouter()
  const params = useParams()
  const pathname = usePathname()

  const athleteIdFromParams =
    typeof params?.athleteId === 'string'
      ? params.athleteId
      : typeof params?.id === 'string'
      ? params.id
      : Array.isArray(params?.athleteId)
      ? params.athleteId[0]
      : Array.isArray(params?.id)
      ? params.id[0]
      : undefined

  const athleteIdFromPath = pathname?.split('/').filter(Boolean).pop()
  const athleteId = athleteIdFromParams || athleteIdFromPath

  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState('')

  const [athlete, setAthlete] = useState<Athlete | null>(null)
  const [maxes, setMaxes] = useState<PlayerLiftMax[]>([])
  const [attendanceLogs, setAttendanceLogs] = useState<AttendanceLog[]>([])
  const [workoutLogs, setWorkoutLogs] = useState<PlayerWorkoutLog[]>([])
  const [submissions, setSubmissions] = useState<MaxSubmission[]>([])
  const [profileImageUrl, setProfileImageUrl] = useState<string | null>(null)
  const [tab,setTab]=useState<'overview'|'performance'|'history'>('overview')
  const [lift,setLift]=useState('Bench Press')
  const [warnings,setWarnings]=useState<string[]>([])

  useEffect(() => {
    loadPlayerDetail()
  }, [athleteId])

  async function loadPlayerDetail() {
    setLoading(true)
    setMessage('')
    setAthlete(null)
    setProfileImageUrl(null)
    setWarnings([])

    if (!athleteId || athleteId === 'players') {
      setMessage(`Missing athlete id in route. Path: ${pathname}`)
      setLoading(false)
      return
    }

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser()

    if (userError || !user) {
      router.push('/login')
      return
    }

    const { data: myProfile, error: myProfileError } = await supabase
      .from('profiles')
      .select('role, approval_status')
      .eq('id', user.id)
      .single()

    if (myProfileError || !myProfile) {
      router.push('/login')
      return
    }

    if (myProfile.role !== 'admin' || myProfile.approval_status !== 'approved') {
      router.push('/admin')
      return
    }

    const { data: athleteData, error: athleteError } = await supabase
      .from('athletes')
      .select(
        'id, first_name, last_name, team_level, profile_image_path, grad_year, positions, tags, height, weight, forty_yard_dash, pro_shuttle'
      )
      .eq('id', athleteId)
      .maybeSingle()

    if (athleteError) {
      setMessage(`Could not load athlete: ${athleteError.message}`)
      setLoading(false)
      return
    }

    if (!athleteData) {
      setMessage('No athlete found for that player.')
      setLoading(false)
      return
    }

    setAthlete(athleteData as Athlete)

    const [maxesResult, attendanceResult, workoutLogsResult, submissionsResult] =
      await Promise.all([
        supabase
          .from('player_lift_maxes')
          .select('*')
          .eq('athlete_id', athleteData.id)
          .order('lift_name', { ascending: true }),

        supabase
          .from('player_attendance_logs')
          .select('*')
          .eq('athlete_id', athleteData.id)
          .order('attendance_date', { ascending: false }),

        supabase
          .from('player_workout_logs')
          .select('*')
          .eq('athlete_id', athleteData.id)
          .order('workout_date', { ascending: false })
          .order('created_at', { ascending: false }),

        supabase
          .from('player_max_submissions')
          .select('*')
          .eq('athlete_id', athleteData.id)
          .order('created_at', { ascending: false }),
      ])

    setWarnings([['maxes',maxesResult.error],['attendance',attendanceResult.error],['workout logs',workoutLogsResult.error],['submissions',submissionsResult.error]].filter(([,err])=>!!err).map(([name])=>String(name)))
    setMaxes((maxesResult.data as PlayerLiftMax[]) || [])
    setAttendanceLogs((attendanceResult.data as AttendanceLog[]) || [])
    setWorkoutLogs((workoutLogsResult.data as PlayerWorkoutLog[]) || [])
    setSubmissions((submissionsResult.data as MaxSubmission[]) || [])

    await loadProfilePhoto(athleteData.profile_image_path)

    setLoading(false)
  }

  async function loadProfilePhoto(path: string | null) {
    if (!path) {
      setProfileImageUrl(null)
      return
    }

    const { data, error } = await supabase.storage
      .from('player-photos')
      .createSignedUrl(path, 60 * 60)

    if (error || !data?.signedUrl) {
      setProfileImageUrl(null)
      return
    }

    setProfileImageUrl(data.signedUrl)
  }

  const attendanceStats = useMemo(() => {
    const total = attendanceLogs.length
    const present = attendanceLogs.filter((log) => log.status === 'PRESENT').length
    const absent = attendanceLogs.filter((log) => log.status === 'ABSENT').length
    const late = attendanceLogs.filter((log) => log.status === 'LATE').length
    const rate = total > 0 ? Math.round(((present + late) / total) * 100) : 0
    return { total, present, absent, late, rate }
  }, [attendanceLogs])

  const groupedWorkouts = useMemo(() => {
    const map = new Map<string, PlayerWorkoutLog[]>()

    workoutLogs.forEach((log) => {
      const existing = map.get(log.workout_date) || []
      existing.push(log)
      map.set(log.workout_date, existing)
    })

    return Array.from(map.entries())
      .map(([workout_date, logs]) => ({ workout_date, logs }))
      .sort((a, b) => b.workout_date.localeCompare(a.workout_date))
  }, [workoutLogs])

  const uniqueWorkoutDays = useMemo(() => {
    return new Set(workoutLogs.map((log) => log.workout_date)).size
  }, [workoutLogs])

  const recentLogs = useMemo(() => workoutLogs.slice(0, 12), [workoutLogs])

  const totalWeightLifted = useMemo(() => {
    return workoutLogs.reduce((sum, log) => {
      const weight = log.weight ?? 0
      const reps = log.reps_completed ?? 0
      return sum + weight * reps
    }, 0)
  }, [workoutLogs])

  const favoriteLift = useMemo(() => {
    if (workoutLogs.length === 0) return '—'

    const counts = new Map<string, number>()

    workoutLogs.forEach((log) => {
      counts.set(log.exercise, (counts.get(log.exercise) || 0) + 1)
    })

    let winner = '—'
    let maxCount = 0

    counts.forEach((count, name) => {
      if (count > maxCount) {
        maxCount = count
        winner = name
      }
    })

    return winner
  }, [workoutLogs])

  const trainingTotals = useMemo(() => measurementTotals(workoutLogs), [workoutLogs])
  const trend=useMemo(()=>{const days=new Map<string,number>();for(const log of workoutLogs){if(log.exercise.toLowerCase()===lift.toLowerCase()&&log.weight!=null&&log.weight>0&&(log.reps_completed??0)>0)days.set(log.workout_date,Math.max(days.get(log.workout_date)||0,log.weight))}return Array.from(days.entries()).sort(([a],[b])=>a.localeCompare(b)).slice(-12)},[workoutLogs,lift])
  const peak=Math.max(1,...trend.map(([,w])=>w))
  if(loading)return <p role="status">Loading athlete profile…</p>
  if(!athlete)return <section><p role="alert">{message||'Athlete not found.'}</p><a href="/admin/players">Back to roster</a></section>
  return <main className="ap">
    <header className="ap-hero"><div className="ap-person"><div className="ap-avatar">{profileImageUrl?<Image src={profileImageUrl} alt="Athlete profile photo" width={72} height={72} unoptimized style={{objectFit:'cover',borderRadius:'50%'}}/>:athlete.first_name?.[0]||'P'}</div><div><small>VALLEY CHRISTIAN • ATHLETE DEVELOPMENT</small><h1>{athlete.first_name} {athlete.last_name}</h1><p>{[athlete.team_level,athlete.grad_year?'Class of '+athlete.grad_year:null,athlete.positions?.join(' / ')].filter(Boolean).join(' · ')}</p></div></div><div className="ap-actions"><a href="/admin/players">← Roster</a><a href="/admin/maxes">Manage maxes</a><a href="/admin/attendance-report">Attendance report</a><a href="/admin/leaderboard">Leaderboard</a></div></header>
    {message&&<p role="status">{message}</p>}{!!warnings.length&&<p className="ap-warning" role="alert">Some data could not load: {warnings.join(', ')}. Stats may be incomplete.</p>}
    <div className="ap-stats">{[['Training days',uniqueWorkoutDays],['Logged sets',workoutLogs.length],['Attendance',attendanceStats.total?attendanceStats.rate+'%':'—'],['Volume (lbs)',totalWeightLifted.toLocaleString()]].map(([label,v])=><div key={label}><small>{label}</small><strong>{v}</strong></div>)}</div>
    <nav className="ap-tabs" aria-label="Athlete sections">{(['overview','performance','history'] as const).map(t=><button key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}>{t==='overview'?'Overview':t==='performance'?'Performance':'Training history'}</button>)}</nav>
    {tab==='overview'&&<div className="ap-grid">
      <section className="ap-panel"><h2>Athletic profile</h2><div className="ap-metrics">{[['Height',athlete.height||'—'],['Weight',athlete.weight!=null?athlete.weight+' lbs':'—'],['40-yard dash',athlete.forty_yard_dash!=null?formatTime(athlete.forty_yard_dash)+' sec':'—'],['Pro shuttle',athlete.pro_shuttle!=null?formatTime(athlete.pro_shuttle)+' sec':'—']].map(([l,v])=><div key={l}><small>{l}</small><strong>{v}</strong></div>)}</div><p>Tags: {athlete.tags?.join(', ')||'None'}</p><a href="/admin/players">Edit athlete from roster →</a></section>
      <section className="ap-panel"><h2>Current maxes</h2>{!maxes.length?<p>No maxes saved yet.</p>:<div className="ap-metrics">{maxes.map(m=><div key={m.id}><small>{m.lift_name}</small><strong>{m.max_weight} lbs</strong><small>{m.tested_on||'No test date'}</small></div>)}</div>}<button onClick={()=>setTab('performance')}>View performance →</button></section>
      <section className="ap-panel"><h2>Recent lift entries</h2>{!recentLogs.length?<p>No sets logged yet.</p>:recentLogs.slice(0,8).map(log=><div key={log.id} className="ap-row"><div><strong>{log.exercise}</strong><small>{log.workout_date} · Set {log.set_number}</small></div><span>{formatLoggedSet(log)}</span></div>)}<p>Most logged exercise: <strong>{favoriteLift}</strong></p></section>
      <section className="ap-panel"><h2>Attendance summary</h2>{attendanceStats.total?<><strong>{attendanceStats.rate}% present or late</strong><progress value={attendanceStats.present+attendanceStats.late} max={attendanceStats.total}/></>:<p>No attendance records yet.</p>}<div className="ap-metrics">{[['Present',attendanceStats.present],['Late',attendanceStats.late],['Absent',attendanceStats.absent],['Records',attendanceStats.total]].map(([l,v])=><div key={l}><small>{l}</small><strong>{v}</strong></div>)}</div><button onClick={()=>setTab('history')}>View history →</button></section>
    </div>}
    {tab==='performance'&&<div className="ap-grid"><section className="ap-panel"><h2>Logged training totals</h2><dl><dt>Reps</dt><dd>{trainingTotals.reps.toLocaleString()}</dd><dt>Time</dt><dd>{trainingTotals.seconds.toLocaleString()} seconds</dd><dt>Distance</dt><dd>{trainingTotals.yards.toLocaleString()} yards</dd></dl></section><section className="ap-panel"><h2>Strength progression</h2><label>Exercise<select value={lift} onChange={e=>setLift(e.target.value)}>{Array.from(new Set(['Bench Press','Back Squat','Deadlift','Hang Clean','Front Squat','Overhead Press',...workoutLogs.map(l=>l.exercise)])).sort().map(l=><option key={l}>{l}</option>)}</select></label><p>Heaviest logged set per day, last 12 recorded days. Not a tested max.</p>{trend.length?<div className="ap-chart">{trend.map(([d,w])=><div key={d}><span>{w}</span><div className="ap-bar" style={{height:Math.max(3,w/peak*130)+'px'}}/><small>{d.slice(5)}</small></div>)}</div>:<p>No weighted sets recorded for this exercise.</p>}</section>
    <section className="ap-panel"><h2>Max records</h2>{!maxes.length?<p>No maxes saved.</p>:maxes.map(m=><div className="ap-row" key={m.id}><div><strong>{m.lift_name}</strong><small>{m.tested_on||'—'} · Est. 1RM {m.estimated_one_rm??'—'}</small>{m.notes&&<small>{m.notes}</small>}</div><b>{m.max_weight} lbs</b></div>)}</section>
    <section className="ap-panel"><h2>Max submissions</h2>{!submissions.length?<p>No submissions yet.</p>:submissions.map(x=><div className="ap-row" key={x.id}><div><strong>{x.lift_name} · {x.submitted_weight} lbs</strong><small>{x.tested_on||'—'}{x.notes?' · '+x.notes:''}</small></div><span>{x.status}</span></div>)}<a href="/admin/max-submissions">Review submissions →</a></section></div>}
    {tab==='history'&&<div className="ap-grid"><section className="ap-panel"><h2>Attendance history</h2>{!attendanceLogs.length?<p>No records.</p>:attendanceLogs.map(l=><div className="ap-row" key={l.id}><span>{l.attendance_date}</span><strong>{l.status}</strong></div>)}</section><section className="ap-panel"><h2>Workout history</h2>{!groupedWorkouts.length?<p>No workout history yet.</p>:groupedWorkouts.map(g=><details className="ap-day" key={g.workout_date}><summary>{g.workout_date} · {g.logs.length} logged sets</summary>{g.logs.map(l=><div className="ap-row" key={l.id}><div>{l.exercise} · Set {l.set_number}{l.notes&&<small>{l.notes}</small>}</div><strong>{formatLoggedSet(l)}</strong></div>)}</details>)}</section></div>}
    <style jsx global>{`
      .ap{background:#f3f5f8;color:#14233c;padding:clamp(10px,2vw,24px);font-family:Arial,sans-serif;border-radius:9px;font-size:14px}.ap *{box-sizing:border-box}.ap-hero{background:#10233f;color:white;border-bottom:3px solid #eab83e;border-radius:8px;padding:16px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}.ap-person{display:flex;align-items:center;gap:12px;min-width:0}.ap-avatar{width:72px;height:72px;flex-shrink:0;background:#294369;border-radius:50%;display:grid;place-items:center;font-size:30px;font-weight:800;overflow:hidden}.ap-hero small{color:#eab83e;font-size:10px;letter-spacing:1px;font-weight:800}.ap h1{font-size:26px;margin:5px 0}.ap h2{font-size:17px;margin:0 0 10px}.ap-hero p{color:#dbe5f0;margin:0}.ap-actions,.ap-tabs{display:flex;gap:6px;flex-wrap:wrap}.ap button,.ap-actions a{font:inherit;font-size:12px;font-weight:700;background:white;color:#10233f;border:1px solid #cbd5e1;border-radius:5px;padding:8px 10px;text-decoration:none;cursor:pointer}.ap-tabs{margin:12px 0}.ap button[aria-pressed=true]{background:#eab83e;border-color:#d6a62c}.ap-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(125px,1fr));gap:8px;margin:12px 0}.ap-stats>div,.ap-panel{background:white;border:1px solid #dbe1e9;border-radius:8px;padding:13px;min-width:0}.ap-stats small,.ap-metrics small,.ap-row small{display:block;color:#536278;font-size:11px}.ap-stats strong{display:block;font-size:23px;margin-top:5px}.ap-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:10px;align-items:start}.ap-metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,125px),1fr));gap:8px;margin:10px 0}.ap-metrics>div{background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:9px}.ap-metrics strong{display:block;font-size:18px;margin:4px 0}.ap-panel p{font-size:13px;color:#536278}.ap-panel a{color:#164e96;font-weight:700;font-size:13px}.ap-row{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;border-bottom:1px solid #e2e8f0;padding:9px 0;font-size:13px}.ap-row small{margin-top:4px}.ap-panel progress{width:100%;accent-color:#c79a24;display:block;margin:9px 0;height:10px}.ap-panel select{display:block;padding:8px;border:1px solid #cbd5e1;border-radius:5px;background:white;color:#14233c;width:100%;margin:4px 0}.ap-day{border:1px solid #e2e8f0;border-radius:6px;padding:9px;margin:6px 0}.ap-day summary{font-weight:700;cursor:pointer}.ap-chart{display:flex;align-items:end;gap:6px;overflow-x:auto;padding:8px 0}.ap-chart>div{display:flex;flex-direction:column;align-items:center;gap:3px;flex:1;min-width:30px;font-size:11px}.ap-bar{background:#c79a24;width:100%;border-radius:3px 3px 0 0}.ap-warning{color:#991b1b}.ap :focus-visible{outline:2px solid #b88b13;outline-offset:2px}
    `}</style>
  </main>
}
