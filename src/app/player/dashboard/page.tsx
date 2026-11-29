'use client'

import { formatLoggedSet, type WorkoutMeasurements, isLoggedSet, measurementTotals } from '@/lib/workout-logging'
import { measurementType, type MeasurementType } from '@/lib/exercise-measurement'

import React, { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import Image from 'next/image'
import { supabase } from '../../../lib/supabase'

type Athlete = {
  id: string
  first_name: string
  last_name: string
  team_level: string | null
  profile_image_path: string | null
  grad_year: number | null
  positions: string[] | null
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

type PlayerBadge = {
  id: string
  awarded_at: string
  notes: string | null
  badges:
    | {
        id: string
        code: string
        name: string
        description: string | null
        icon: string | null
        category: string
      }
    | {
        id: string
        code: string
        name: string
        description: string | null
        icon: string | null
        category: string
      }[]
}
const MAIN_LIFTS = [
  'Bench Press',
  'Back Squat',
  'Deadlift',
  'Hang Clean',
  'Front Squat',
  'Overhead Press',
]

export default function PlayerDashboardPage() {
  const router = useRouter()

  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState('')

  const [athlete, setAthlete] = useState<Athlete | null>(null)
  const [maxes, setMaxes] = useState<PlayerLiftMax[]>([])
  const [attendanceLogs, setAttendanceLogs] = useState<AttendanceLog[]>([])
  const [workoutLogs, setWorkoutLogs] = useState<PlayerWorkoutLog[]>([])
  const [submissions, setSubmissions] = useState<MaxSubmission[]>([])
  const [playerBadges, setPlayerBadges] = useState<PlayerBadge[]>([])

  const [selectedLift, setSelectedLift] = useState(MAIN_LIFTS[0])
  const [submittedWeight, setSubmittedWeight] = useState('')
  const [testedOn, setTestedOn] = useState(new Date().toISOString().split('T')[0])
  const [submissionNotes, setSubmissionNotes] = useState('')

  const [profileImageUrl, setProfileImageUrl] = useState<string | null>(null)
  const [uploadingPhoto, setUploadingPhoto] = useState(false)
  const [todayWorkout,setTodayWorkout] = useState<{id:string;title:string;workout_data:{exercises:{name:string;mode?:MeasurementType;sets:{setNumber:number}[]}[]}}|null>(null)
  const [todayError,setTodayError] = useState(false)
  const [todayComplete,setTodayComplete] = useState<boolean|null>(null)
  const [nextWorkout,setNextWorkout] = useState<{title:string;workout_date:string}|null>(null)
  const [trendLift,setTrendLift] = useState(MAIN_LIFTS[0])
  const [tab,setTab] = useState<'overview'|'performance'|'history'>('overview')
  const [submittingMax,setSubmittingMax] = useState(false)
  const [dataErrors,setDataErrors] = useState<string[]>([])

  useEffect(() => {
    loadDashboard()
  }, [])

  async function handleLogout() {
    await supabase.auth.signOut()
    router.push('/login')
  }

  async function loadDashboard() {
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

    if (profile.approval_status !== 'approved' || (profile.role !== 'athlete' && profile.role !== 'player')) {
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
      .select(
        'id, first_name, last_name, team_level, profile_image_path, grad_year, positions, height, weight, forty_yard_dash, pro_shuttle'
      )
      .eq('id', profile.athlete_id)
      .maybeSingle()

    if (athleteError) {
      setMessage(`Could not load your athlete profile: ${athleteError.message}`)
      setLoading(false)
      return
    }

    if (!athleteData) {
      setMessage('No athlete record was found for your account.')
      setLoading(false)
      return
    }

    setAthlete(athleteData as Athlete)
    const today = new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
    setTodayComplete(null)
    const [todayResult,nextResult] = await Promise.all([
      supabase.from('daily_workouts').select('id,title,workout_data').eq('team_level',athleteData.team_level||'').eq('workout_date',today).order('created_at',{ascending:false}).limit(1).maybeSingle(),
      supabase.from('daily_workouts').select('title,workout_date').eq('team_level',athleteData.team_level||'').gt('workout_date',today).order('workout_date').limit(1).maybeSingle()
    ])
    setTodayError(!!todayResult.error)
    setTodayWorkout(todayResult.data||null)
    setNextWorkout(nextResult.data||null)
    if(todayResult.data){const result=await supabase.from('player_workout_completions').select('completed_at').eq('athlete_id',athleteData.id).eq('workout_id',todayResult.data.id).maybeSingle();if(!result.error)setTodayComplete(!!result.data?.completed_at)}

    const [
      maxesResult,
      attendanceResult,
      workoutLogsResult,
      submissionsResult,
      badgesResult,
    ] = await Promise.all([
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

      supabase
        .from('player_badges')
        .select(`
          id,
          awarded_at,
          notes,
          badges (
            id,
            code,
            name,
            description,
            icon,
            category
          )
        `)
        .eq('athlete_id', athleteData.id)
        .order('awarded_at', { ascending: false }),
    ])

    setDataErrors([['maxes',maxesResult.error],['attendance',attendanceResult.error],['workout history',workoutLogsResult.error],['submissions',submissionsResult.error],['badges',badgesResult.error],['upcoming workouts',nextResult.error]].filter(([,err])=>!!err).map(([name])=>String(name)))
    setMaxes((maxesResult.data as PlayerLiftMax[]) || [])
    setAttendanceLogs((attendanceResult.data as AttendanceLog[]) || [])
    setWorkoutLogs((workoutLogsResult.data as PlayerWorkoutLog[]) || [])
    setSubmissions((submissionsResult.data as MaxSubmission[]) || [])
    setPlayerBadges(((badgesResult.data ?? []) as unknown as PlayerBadge[]))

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

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file || !athlete || uploadingPhoto) return
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024){setMessage('Choose a JPG, PNG or WebP image under 5 MB.');return}

    setUploadingPhoto(true)
    setMessage('')

    const fileExt = file.type==='image/png'?'png':file.type==='image/webp'?'webp':'jpg'
    const filePath = `${athlete.id}/profile.${fileExt}`

    const { error: uploadError } = await supabase.storage
      .from('player-photos')
      .upload(filePath, file, {
        upsert: true,
        contentType: file.type,
      })

    if (uploadError) {
      setMessage(`Photo upload failed: ${uploadError.message}`)
      setUploadingPhoto(false)
      return
    }

    const { error: athleteError } = await supabase
      .from('athletes')
      .update({ profile_image_path: filePath })
      .eq('id', athlete.id)

    if (athleteError) {
      setMessage(`Photo saved, but athlete profile update failed: ${athleteError.message}`)
      setUploadingPhoto(false)
      return
    }

    setMessage('Profile photo updated.')
    await loadDashboard()
    setUploadingPhoto(false)
    setMessage('Profile photo updated.')
  }

  async function submitMaxEntry(e: React.FormEvent) {
    e.preventDefault()
    setMessage('')

    if (!athlete) {
      setMessage('Could not find your athlete profile.')
      return
    }

    if (!selectedLift) {
      setMessage('Please choose a lift.')
      return
    }

    if (!submittedWeight.trim()) {
      setMessage('Please enter a weight.')
      return
    }

    const parsedWeight = Number(submittedWeight)

    if (!Number.isFinite(parsedWeight) || parsedWeight<=0) {
      setMessage('Weight must be a valid number.')
      return
    }

    if(submittingMax)return
    setSubmittingMax(true)
    const { error } = await supabase.from('player_max_submissions').insert([
      {
        athlete_id: athlete.id,
        lift_name: selectedLift,
        submitted_weight: parsedWeight,
        tested_on: testedOn || null,
        notes: submissionNotes.trim() || null,
        status: 'pending',
      },
    ])

    if (error) {
      setSubmittingMax(false)
      setMessage(`Could not submit max: ${error.message}`)
      return
    }

    setMessage('Max submitted for coach approval.')
    setSubmittedWeight('')
    setSubmissionNotes('')
    await loadDashboard()
    setSubmittingMax(false)
    setMessage('Max submitted for coach approval.')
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
  const trend=useMemo(()=>{
    const map=new Map<string,number>()
    for(const log of workoutLogs){if(log.exercise.trim().toLowerCase()===trendLift.toLowerCase()&&typeof log.weight==='number'&&log.weight>0&&(log.reps_completed??0)>0)map.set(log.workout_date,Math.max(map.get(log.workout_date)||0,log.weight))}
    return Array.from(map.entries()).sort(([a],[b])=>a.localeCompare(b)).slice(-12)
  },[workoutLogs,trendLift])
  const expected=(todayWorkout?.workout_data?.exercises||[]).flatMap(ex=>(ex.sets||[]).map(set=>({name:ex.name,num:set.setNumber,mode:measurementType(ex.mode)})))
  const logged=expected.filter(set=>workoutLogs.some(log=>log.workout_id===todayWorkout?.id&&log.exercise===set.name&&log.set_number===set.num&&isLoggedSet(log,set.mode))).length
  const maxTrend=Math.max(1,...trend.map(([,w])=>w))
  const stats=[['Training days',String(uniqueWorkoutDays)],['Logged sets',String(workoutLogs.length)],['Attendance',attendanceStats.total?attendanceStats.rate+'%':'—'],['Volume (lbs)',totalWeightLifted.toLocaleString()]]
  if(loading)return <main className="pd-loading">Loading your dashboard…</main>
  if(!athlete)return <main style={{padding:20}}><h1>Player Dashboard</h1><p>{message||'Player profile unavailable.'}</p><button onClick={handleLogout}>Log out</button></main>
  return <main className="pd">
    <header className="pd-hero"><div className="pd-identity"><div className="pd-avatar">{profileImageUrl?<Image src={profileImageUrl} alt="Profile photo" width={68} height={68} unoptimized style={{objectFit:'cover',borderRadius:'50%'}}/>:athlete.first_name?.[0]||'P'}</div><div><small>VALLEY CHRISTIAN • EAGLE STRENGTH</small><h1>Welcome, {athlete.first_name}</h1><p>{[athlete.team_level,athlete.grad_year?'Class of '+athlete.grad_year:null,athlete.positions?.join(' / ')].filter(Boolean).join(' · ')}</p></div></div><div className="pd-actions"><a href="/player/edit-profile">Edit profile</a><button onClick={handleLogout}>Log out</button></div></header>
    {message&&<p role="status" className="pd-notice">{message}</p>}
    {!!dataErrors.length&&<p role="alert" className="pd-notice">Some data could not load: {dataErrors.join(', ')}. Stats for those sections may be incomplete.</p>}
    <section className="pd-today"><div><small>TODAY'S TRAINING</small><h2>{todayError?'Workout unavailable':todayWorkout?.title||'No workout scheduled'}</h2><p>{todayError?'Try refreshing or contact your coach.':todayWorkout?expected.length+' prescribed sets · '+logged+' logged'+(todayComplete?' · Submitted':''):'Check upcoming workouts for your next training day.'}</p>{todayWorkout&&<progress max={Math.max(1,expected.length)} value={logged} aria-label="Workout sets logged"/>}</div><a className="pd-gold" href={todayWorkout||todayError?'/player/workout':'/player/upcoming-workouts'}>{todayComplete?'View workout':todayWorkout?logged?'Resume workout':'Start workout':'View schedule'} →</a></section>
    <nav className="pd-links" aria-label="Player navigation"><a href="/player/calendar">Team calendar</a><a href="/player/upcoming-workouts">Upcoming workouts</a><a href="/player/leaderboard">Leaderboard</a></nav>
    <div className="pd-stats">{stats.map(([label,value])=><div key={label}><small>{label}</small><strong>{value}</strong></div>)}</div>
    <nav className="pd-tabs" aria-label="Dashboard sections">{(['overview','performance','history'] as const).map(t=><button key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}>{t==='overview'?'Overview':t==='performance'?'Performance':'Training history'}</button>)}</nav>
    {tab==='overview'&&<div className="pd-grid">
      <section className="pd-panel"><div className="pd-title"><h2>Current maxes</h2><button onClick={()=>setTab('performance')}>View all / submit</button></div><div className="pd-maxes">{MAIN_LIFTS.map(l=>{const m=maxes.find(x=>x.lift_name===l);return <div key={l}><small>{l}</small><strong>{m?m.max_weight+' lbs':'—'}</strong><small>{m?.tested_on||'Not recorded'}</small></div>})}</div></section>
      <section className="pd-panel"><h2>Next scheduled workout</h2>{nextWorkout?<><h3>{nextWorkout.title}</h3><p>{nextWorkout.workout_date}</p></>:<p>No upcoming workout available.</p>}<a href="/player/upcoming-workouts">View training schedule →</a><hr/><h2>Athlete profile</h2><div className="pd-profile">{[['Height',athlete.height||'—'],['Weight',athlete.weight!=null?athlete.weight+' lbs':'—'],['40-yard dash',athlete.forty_yard_dash!=null?Number(athlete.forty_yard_dash).toFixed(2)+' sec':'—'],['Pro shuttle',athlete.pro_shuttle!=null?Number(athlete.pro_shuttle).toFixed(2)+' sec':'—']].map(([label,v])=><div key={label}><small>{label}</small><strong>{v}</strong></div>)}</div><label className="pd-upload">{uploadingPhoto?'Uploading…':'Update profile photo'}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={uploadingPhoto} onChange={handlePhotoUpload}/></label></section>
      <section className="pd-panel"><h2>Badges & awards</h2>{!playerBadges.length?<p>No badges earned yet.</p>:<div className="pd-awards">{playerBadges.map(entry=>{const b=Array.isArray(entry.badges)?entry.badges[0]:entry.badges;return b?<article key={entry.id}><strong>{b.icon||'🏅'} {b.name}</strong><p>{b.description||'Award earned'}</p><small>{new Date(entry.awarded_at).toLocaleDateString()}</small></article>:null})}</div>}</section>
      <section className="pd-panel"><div className="pd-title"><h2>Recent training</h2><button onClick={()=>setTab('history')}>Full history</button></div>{!groupedWorkouts.length?<p>No sets logged yet.</p>:groupedWorkouts.slice(0,5).map(g=><div className="pd-row" key={g.workout_date}><strong>{g.workout_date}</strong><span>{g.logs.length} logged sets</span></div>)}<p>Most logged exercise: <strong>{favoriteLift}</strong></p></section>
    </div>}
    {tab==='performance'&&<div className="pd-grid"><section className="pd-panel"><h2>Logged training totals</h2><dl><dt>Reps</dt><dd>{trainingTotals.reps.toLocaleString()}</dd><dt>Time</dt><dd>{trainingTotals.seconds.toLocaleString()} seconds</dd><dt>Distance</dt><dd>{trainingTotals.yards.toLocaleString()} yards</dd></dl></section><section className="pd-panel"><h2>Strength progression</h2><label>Exercise<select value={trendLift} onChange={e=>setTrendLift(e.target.value)}>{Array.from(new Set([...MAIN_LIFTS,...workoutLogs.map(x=>x.exercise)])).sort().map(l=><option key={l}>{l}</option>)}</select></label><p>Heaviest successfully logged set per training day (lbs), last 12 recorded days. Not a tested max.</p>{trend.length?<div className="pd-chart">{trend.map(([date,w])=><div key={date}><span>{w}</span><div style={{height:Math.max(3,w/maxTrend*120)+'px'}} className="pd-bar"/><small>{date.slice(5)}</small></div>)}</div>:<p>No weighted sets recorded for this lift yet.</p>}</section>
    <section className="pd-panel"><h2>All approved max records</h2>{!maxes.length?<p>No maxes saved yet.</p>:maxes.map(m=><div className="pd-row" key={m.id}><div><strong>{m.lift_name}</strong><small>{m.tested_on||'No test date'} · Est. 1RM {m.estimated_one_rm??'—'}</small></div><b>{m.max_weight} lbs</b></div>)}</section>
    <section className="pd-panel"><h2>Submit a new max</h2><form onSubmit={submitMaxEntry}><label>Lift<select value={selectedLift} onChange={e=>setSelectedLift(e.target.value)}>{MAIN_LIFTS.map(l=><option key={l}>{l}</option>)}</select></label><label>Weight (lbs)<input type="number" min="1" step="any" required value={submittedWeight} onChange={e=>setSubmittedWeight(e.target.value)}/></label><label>Test date<input type="date" value={testedOn} onChange={e=>setTestedOn(e.target.value)}/></label><label>Notes<input value={submissionNotes} onChange={e=>setSubmissionNotes(e.target.value)}/></label><button className="pd-gold" disabled={submittingMax} type="submit">{submittingMax?'Submitting…':'Submit for coach approval'}</button></form></section>
    <section className="pd-panel"><h2>Max submissions</h2>{!submissions.length?<p>No submissions yet.</p>:submissions.map(x=><div className="pd-row" key={x.id}><strong>{x.lift_name} · {x.submitted_weight} lbs</strong><span style={{textTransform:'capitalize'}}>{x.status}</span></div>)}</section></div>}
    {tab==='history'&&<div className="pd-grid"><section className="pd-panel"><h2>Attendance</h2><p>{attendanceStats.total?attendanceStats.rate+'% attendance (present + late)':'No attendance records yet'}</p>{attendanceStats.total>0&&<progress value={attendanceStats.present+attendanceStats.late} max={attendanceStats.total}/>}<div className="pd-profile">{[['Present',attendanceStats.present],['Late',attendanceStats.late],['Absent',attendanceStats.absent],['Records',attendanceStats.total]].map(([l,v])=><div key={l}><small>{l}</small><strong>{v}</strong></div>)}</div>{attendanceLogs.slice(0,10).map(log=><div className="pd-row" key={log.id}><span>{log.attendance_date}</span><strong>{log.status}</strong></div>)}</section><section className="pd-panel"><h2>Workout history</h2>{!groupedWorkouts.length?<p>No workout history yet.</p>:groupedWorkouts.map(g=><details className="pd-day" key={g.workout_date}><summary>{g.workout_date} · {g.logs.length} logged sets</summary>{g.logs.map(log=><div className="pd-row" key={log.id}><span>{log.exercise} · Set {log.set_number}</span><strong>{formatLoggedSet(log)}</strong></div>)}</details>)}</section></div>}
    <style jsx global>{`
      .pd{max-width:1500px;margin:0 auto;background:#f3f5f8;color:#14233c;padding:clamp(10px,2vw,24px);min-height:100vh;font-family:Arial,sans-serif;font-size:14px}.pd *{box-sizing:border-box}.pd h1{font-size:25px;margin:5px 0}.pd h2{font-size:17px;margin:0 0 9px}.pd h3{font-size:16px;margin:8px 0}.pd p{font-size:13px;color:#536278;line-height:1.5}.pd-hero{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;background:#10233f;color:white;border-bottom:3px solid #eab83e;border-radius:9px;padding:16px}.pd-hero p{color:#dbe5f0;margin:0}.pd-hero small{color:#eab83e;font-size:10px;font-weight:800;letter-spacing:1px}.pd-identity{display:flex;align-items:center;gap:12px;min-width:0}.pd-avatar{width:68px;height:68px;flex-shrink:0;border-radius:50%;display:grid;place-items:center;background:#294369;color:white;font-size:30px;font-weight:800;overflow:hidden}.pd-actions,.pd-links,.pd-tabs{display:flex;gap:8px;flex-wrap:wrap}.pd button,.pd-actions a,.pd-links a,.pd-gold,.pd-upload{background:white;color:#14233c;border:1px solid #cbd5e1;border-radius:6px;padding:8px 11px;font:inherit;font-size:12px;font-weight:700;text-decoration:none;cursor:pointer}.pd button:disabled{opacity:.5}.pd .pd-gold,.pd-tabs button[aria-pressed=true]{background:#eab83e;color:#10233f;border-color:#d6a62c}.pd-today{display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap;background:white;border:1px solid #dbe1e9;border-left:4px solid #eab83e;border-radius:8px;padding:15px;margin-top:12px}.pd-today h2{font-size:21px;margin:4px 0}.pd-today p{margin:4px 0}.pd-today small,.pd small{font-size:12px}.pd progress{width:100%;accent-color:#c79a24;height:10px}.pd-links,.pd-tabs{margin:12px 0}.pd-links a{flex:1;text-align:center}.pd-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}.pd-stats>div,.pd-panel{background:white;border:1px solid #dbe1e9;border-radius:8px;padding:13px;min-width:0}.pd-stats small,.pd-profile small,.pd-maxes small,.pd-row small{display:block;color:#536278;font-size:11px}.pd-stats strong{font-size:clamp(17px,2vw,25px);display:block;margin-top:5px;overflow-wrap:anywhere}.pd-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:12px;align-items:start}.pd-title{display:flex;justify-content:space-between;gap:8px;align-items:center;margin-bottom:8px}.pd-title h2{margin:0}.pd-maxes,.pd-profile,.pd-awards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,125px),1fr));gap:8px;margin:10px 0}.pd-maxes>div,.pd-profile>div,.pd-awards article{background:#f8fafc;border:1px solid #e2e8f0;padding:9px;border-radius:6px;min-width:0}.pd-maxes strong,.pd-profile strong{display:block;margin:5px 0;font-size:18px}.pd-row{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;border-bottom:1px solid #e2e8f0;padding:9px 0;font-size:13px}.pd-row span{color:#536278}.pd-panel a{color:#164e96;font-weight:700;font-size:13px}.pd-panel hr{border:0;border-top:1px solid #e2e8f0;margin:15px 0}.pd-upload{display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap}.pd-upload input{max-width:100%;width:100%;font-size:11px}.pd-panel label:not(.pd-upload){display:block;font-size:12px;font-weight:700;margin:8px 0}.pd-panel input:not([type=file]),.pd-panel select{display:block;width:100%;margin-top:4px;padding:9px;border:1px solid #cbd5e1;border-radius:5px;background:white;color:#14233c;font:inherit}.pd-day{border:1px solid #e2e8f0;border-radius:6px;margin:7px 0;padding:9px}.pd-day summary{cursor:pointer;font-weight:700}.pd-chart{display:flex;align-items:flex-end;gap:6px;overflow-x:auto;padding:10px 0}.pd-chart>div{flex:1;min-width:30px;display:flex;flex-direction:column;align-items:center;gap:4px;font-size:11px}.pd-bar{background:#c79a24;width:100%;border-radius:3px 3px 0 0}.pd-chart small{font-size:10px}.pd-notice{padding:9px;background:white;border:1px solid #cbd5e1;border-radius:6px}.pd :focus-visible{outline:2px solid #b88b13;outline-offset:2px}@media(max-width:550px){.pd-stats{grid-template-columns:repeat(2,minmax(0,1fr))}.pd-today>a{width:100%;text-align:center}.pd h1{font-size:22px}.pd-grid{grid-template-columns:1fr}}
    `}</style>
  </main>
}
