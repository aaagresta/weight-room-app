'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { requireAdmin } from '@/lib/admin'

const groups = [
  { title: 'Training operations', subtitle: 'Plan and run your weight room sessions.', items: [
    ['Start Lift Session','Run the room, timer and attendance.','/admin/session'],
    ['Team Calendar','Plan team events and view the monthly schedule.','/admin/calendar'],
    ['Daily Workout Builder','Create workouts for each team.','/admin/assign-workout'],
    ['Workout Assignments','Manage workout visibility and assignments.','/admin/assignments'],
    ['Live Monitor','Follow player lifting progress live.','/admin/monitor'],
    ['Exercise Library','Manage exercises and lift options.','/admin/exercises'],
  ] },
  { title: 'Athlete performance', subtitle: 'Track development throughout the offseason.', items: [
    ['Players','View athlete profiles and progress.','/admin/players'],
    ['Player Maxes','Track training maxes and personal records.','/admin/maxes'],
    ['Max Submissions','Review player-submitted max updates.','/admin/max-submissions'],
    ['Team Leaderboard','View team performance rankings.','/admin/leaderboard'],
    ['Attendance','Record daily team attendance.','/admin/attendance'],
    ['Attendance Report','Review participation over time.','/admin/attendance-report'],
  ] },
  { title: 'Program administration', subtitle: 'Manage your staff and account access.', items: [
    ['Coaches','View the Valley Christian coaching staff.','/admin/coaches'],
    ['Account Approvals','Review new player and coach accounts.','/admin/account-approvals'],
  ] },
]

export default function AdminPage() {
  const router = useRouter()
  const [ready,setReady] = useState(false)
  useEffect(() => {
    let active = true
    requireAdmin().then(result => {
      if (!active) return
      if (!result.ok) router.replace('/login')
      else setReady(true)
    }).catch(() => { if (active) router.replace('/login') })
    return () => { active = false }
  },[router])

  if (!ready) return <p role="status">Checking coach access…</p>

  return <div className="strength-dashboard">
    <section className="strength-hero">
      <div>
        <div className="strength-eyebrow">VALLEY CHRISTIAN • STRENGTH & CONDITIONING</div>
        <h1>Coach Dashboard</h1>
        <p>Build stronger athletes. Manage your offseason from one place.</p>
      </div>
      <Link className="strength-primary" href="/admin/session">Start lift session →</Link>
    </section>
    {groups.map(group => <section key={group.title} className="strength-section">
      <h2>{group.title}</h2><p className="strength-section-subtitle">{group.subtitle}</p>
      <div className="strength-grid">{group.items.map(([title,description,href]) =>
        <Link key={href} className="strength-card" href={href}>
          <div><h3>{title}</h3><p>{description}</p></div><span aria-hidden="true">→</span>
        </Link>)}</div>
    </section>)}
    <style jsx global>{`
      .strength-dashboard{background:#f3f5f8;color:#14233c;padding:clamp(16px,3vw,32px);border-radius:12px;font-family:Arial,Helvetica,sans-serif}
      .strength-hero{background:#10233f;border-bottom:4px solid #eab83e;color:#fff;padding:clamp(20px,4vw,32px);border-radius:10px;display:flex;align-items:center;justify-content:space-between;gap:20px;flex-wrap:wrap}
      .strength-eyebrow{color:#f3c64f;font-size:11px;font-weight:800;letter-spacing:1.4px}
      .strength-hero h1{font-size:clamp(28px,4vw,40px);font-weight:900;letter-spacing:-1px;margin:8px 0}
      .strength-hero p{color:#dce4ef;margin:0;font-size:14px;line-height:1.5}
      .strength-primary{background:#eab83e;color:#10233f;padding:12px 18px;border-radius:7px;font-weight:800;text-decoration:none;white-space:nowrap}
      .strength-section{margin-top:28px}
      .strength-section h2{font-size:22px;font-weight:800;margin:0 0 4px;letter-spacing:-.4px}
      .strength-section-subtitle{font-size:14px;color:#536278;margin:0 0 14px}
      .strength-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:12px}
      .strength-card{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:18px;background:#fff;color:#14233c;border:1px solid #dbe1e9;border-radius:9px;text-decoration:none;box-shadow:0 2px 6px #14233c09;transition:border-color .15s,box-shadow .15s}
      .strength-card:hover{border-color:#c99b25;box-shadow:0 4px 12px #14233c12}
      .strength-card:focus-visible,.strength-primary:focus-visible{outline:3px solid #b78a19;outline-offset:3px}
      .strength-card h3{font-size:16px;font-weight:800;margin:0 0 6px}
      .strength-card p{font-size:13px;line-height:1.5;color:#536278;margin:0}
      .strength-card span{font-size:20px;color:#8b691b}
    `}</style>
  </div>
}
