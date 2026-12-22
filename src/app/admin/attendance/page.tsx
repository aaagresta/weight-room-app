'use client'

import React,{useEffect,useMemo,useState} from 'react'
import {supabase} from '@/lib/supabase'
import {ATTENDANCE_STATUSES,attendanceLabels,attendanceDate,statusMap,attendanceChanges,attendanceCounts,filterAttendanceAthletes,buildAttendanceReport,type AttendanceStatus,type AttendanceRecord,type AttendanceAthlete} from '@/lib/attendance'
import {loadAttendanceRecords,ATTENDANCE_PAGE_SIZE} from '@/lib/attendance-data'
import './attendance.css'

const PAGE_SIZE=ATTENDANCE_PAGE_SIZE

function StatusBadge({status}:{status?:AttendanceStatus}){
 return <span className={'at-badge '+(status?.toLowerCase()||'unmarked')}>{status?attendanceLabels[status]:'Unmarked'}</span>
}
function Stat({label,value,tone}:{label:string;value:React.ReactNode;tone?:string}){
 return <div className={'at-stat '+(tone||'')}><span>{label}</span><strong>{value}</strong></div>
}

export default function AttendancePage(){
 const [view,setView]=useState<'daily'|'history'>('daily')
 const [date,setDate]=useState(attendanceDate),[loadedDate,setLoadedDate]=useState('')
 const [team,setTeam]=useState('All'),[search,setSearch]=useState('')
 const [athletes,setAthletes]=useState<AttendanceAthlete[]>([])
 const [saved,setSaved]=useState<Record<string,AttendanceStatus>>({}),[draft,setDraft]=useState<Record<string,AttendanceStatus>>({})
 const [rosterBusy,setRosterBusy]=useState(true),[dailyBusy,setDailyBusy]=useState(true),[saving,setSaving]=useState(false)
 const [rosterError,setRosterError]=useState(''),[dailyError,setDailyError]=useState(''),[message,setMessage]=useState('')
 const [refresh,setRefresh]=useState(0)
 const [from,setFrom]=useState(''),[to,setTo]=useState('')
 const [history,setHistory]=useState<AttendanceRecord[]>([]),[historyBusy,setHistoryBusy]=useState(false),[historyError,setHistoryError]=useState('')
 const [sort,setSort]=useState<'name'|'rate'>('name')
 const changes=useMemo(()=>attendanceChanges(date,saved,draft),[date,saved,draft])
 const dirty=changes.length>0
 const invalidRange=!!from&&!!to&&from>to
 useEffect(()=>{if(new URLSearchParams(window.location.search).get('view')==='history')setView('history')},[])
 useEffect(()=>{
  let live=true;setRosterBusy(true);setRosterError('')
  async function load(){
   try{
    const result:AttendanceAthlete[]=[]
    for(let offset=0;;offset+=PAGE_SIZE){
     const {data,error}=await supabase.from('athletes').select('id,first_name,last_name,team_level').order('last_name').order('first_name').order('id').range(offset,offset+PAGE_SIZE-1)
     if(error)throw new Error(error.message)
     const rows=(data||[]) as AttendanceAthlete[];result.push(...rows)
     if(rows.length<PAGE_SIZE)break
    }
    if(live)setAthletes(result)
   }catch(e){if(live)setRosterError(e instanceof Error?e.message:String(e))}
   finally{if(live)setRosterBusy(false)}
  }
  void load();return()=>{live=false}
 },[refresh])
 useEffect(()=>{
  let live=true;setLoadedDate('');setDailyBusy(true);setDailyError('');setSaved({});setDraft({})
  loadAttendanceRecords(date,date).then(rows=>{if(live){const map=statusMap(rows);setSaved(map);setDraft(map);setLoadedDate(date)}}).catch(e=>{if(live)setDailyError(e.message)}).finally(()=>{if(live)setDailyBusy(false)})
  return()=>{live=false}
 },[date,refresh])
 useEffect(()=>{
  if(view!=='history'||invalidRange){setHistoryBusy(false);return}
  let live=true;setHistoryBusy(true);setHistoryError('');setHistory([])
  loadAttendanceRecords(from,to).then(rows=>{if(live)setHistory(rows)}).catch(e=>{if(live)setHistoryError(e.message)}).finally(()=>{if(live)setHistoryBusy(false)})
  return()=>{live=false}
 },[view,from,to,invalidRange,refresh,saved])
 useEffect(()=>{
  function prevent(e:BeforeUnloadEvent){if(dirty){e.preventDefault();e.returnValue=''}}
  window.addEventListener('beforeunload',prevent);return()=>window.removeEventListener('beforeunload',prevent)
 },[dirty])
 const teams=useMemo(()=>Array.from(new Set(athletes.map(a=>(a.team_level||'').trim()).filter(Boolean))).sort(),[athletes])
 const visible=useMemo(()=>filterAttendanceAthletes(athletes,team,search),[athletes,team,search])
 const daily=useMemo(()=>attendanceCounts(visible.flatMap(a=>draft[a.id]?[draft[a.id]]:[])),[visible,draft])
 const report=useMemo(()=>filterAttendanceAthletes(buildAttendanceReport(athletes,history),team,search).sort((a,b)=>sort==='rate'?(b.rate??-1)-(a.rate??-1)||a.last_name.localeCompare(b.last_name):a.last_name.localeCompare(b.last_name)||a.first_name.localeCompare(b.first_name)),[athletes,history,team,search,sort])
 const reportTotals=useMemo(()=>attendanceCounts(report.flatMap(a=>a.records.map(r=>r.status))),[report])
 const locked=loadedDate!==date||rosterBusy||dailyBusy||saving||!!rosterError||!!dailyError
 function changeDate(next:string){if(!next||next===date)return;if(dirty&&!window.confirm('Discard unsaved attendance changes for this date?'))return;setDate(next);setMessage('')}
 function reload(){if(dirty&&!window.confirm('Discard unsaved attendance changes and refresh?'))return;setMessage('');setRefresh(n=>n+1)}
 function mark(id:string,status:AttendanceStatus){setDraft(prev=>({...prev,[id]:status}));setMessage('')}
 function markVisible(status:AttendanceStatus){
  if(!visible.length||locked)return
  if(!window.confirm('Mark '+visible.length+' visible athletes as '+attendanceLabels[status].toLowerCase()+'?'))return
  setDraft(prev=>({...prev,...Object.fromEntries(visible.map(a=>[a.id,status]))}));setMessage('')
 }
 async function save(){
  if(locked||!dirty)return
  setSaving(true);setMessage('')
  try{
   const payload=changes
   const {error}=await supabase.from('player_attendance_logs').upsert(payload,{onConflict:'athlete_id,attendance_date'})
   if(error)throw new Error(error.message)
   setSaved(prev=>({...prev,...statusMap(payload)}))
   setMessage('Saved attendance for '+payload.length+' athlete'+(payload.length===1?'':'s')+'.')
  }catch(e){setMessage('Could not save: '+(e instanceof Error?e.message:String(e)))}
  finally{setSaving(false)}
 }
 return <main className="at-page" data-attendance-unsaved={dirty?"true":"false"} data-attendance-saving={saving?"true":"false"}>
  <header className="at-hero"><div><h1>Attendance</h1><p>Record each lift session and review participation over time.</p></div><button className="at-secondary" disabled={saving||rosterBusy||dailyBusy||(view==='history'&&historyBusy)} onClick={reload}>Refresh data</button></header>
  <nav className="at-tabs" aria-label="Attendance views"><button aria-pressed={view==='daily'} onClick={()=>setView('daily')}>Daily check-in {dirty&&<span className="at-dot" aria-label="Unsaved changes"/>}</button><button aria-pressed={view==='history'} onClick={()=>setView('history')}>History &amp; reports</button></nav>
  <section className="at-panel at-filter">
   {view==='daily'?<label>Attendance date<input type="date" value={date} disabled={saving} onChange={e=>changeDate(e.target.value)}/></label>:<><label>From (optional)<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>Through (optional)<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label></>}
   <label>Team<select value={team} onChange={e=>setTeam(e.target.value)}><option value="All">All teams</option>{teams.map(t=><option key={t}>{t}</option>)}</select></label>
   <label className="at-search">Find athlete<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="First or last name"/></label>
   <button onClick={()=>{setTeam('All');setSearch('');if(view==='history'){setFrom('');setTo('')}}}>Reset filters</button>
  </section>
  {!!rosterError&&<div className="at-error" role="alert">Roster could not load: {rosterError}</div>}
  {view==='daily'?<>
   <div className="at-stats"><Stat label="Players shown" value={visible.length}/><Stat label="Present" value={daily.present} tone="present"/><Stat label="Late" value={daily.late} tone="late"/><Stat label="Absent" value={daily.absent} tone="absent"/><Stat label="Unmarked" value={Math.max(0,visible.length-daily.total)}/></div>
   <section className="at-panel"><div className="at-heading"><div><h2>Daily roster</h2><p>{daily.total} of {visible.length} visible athletes marked</p></div><div className="at-actions">{ATTENDANCE_STATUSES.map(s=><button key={s} disabled={locked||!visible.length} onClick={()=>markVisible(s)}>All {attendanceLabels[s].toLowerCase()}</button>)}</div></div>
   {dailyError&&<p role="alert" className="at-error">Attendance could not load: {dailyError}</p>}
   {rosterBusy||dailyBusy?<p role="status">Loading roster…</p>:!visible.length?<p>No athletes match the filters.</p>:<div className="at-roster">{visible.map(a=><div key={a.id} className="at-athlete"><div className="at-name"><strong>{a.first_name} {a.last_name}</strong><small>{a.team_level||'No team assigned'}</small></div><StatusBadge status={draft[a.id]}/><div role="group" aria-label={'Attendance for '+a.first_name+' '+a.last_name} className="at-status-buttons">{ATTENDANCE_STATUSES.map(status=><button type="button" key={status} className={status.toLowerCase()} aria-pressed={draft[a.id]===status} disabled={locked} onClick={()=>mark(a.id,status)}>{attendanceLabels[status]}</button>)}</div></div>)}</div>}
   </section>
   <div className="at-save-bar"><div><strong>{dailyError||rosterError?'Attendance unavailable':dailyBusy||rosterBusy?'Loading attendance…':dirty?changes.length+' unsaved change'+(changes.length===1?'':'s'):'All changes saved'}</strong><p role="status">{message||'Unmarked athletes are not counted as absent.'}</p></div><div className="at-actions"><button disabled={!dirty||saving} onClick={()=>{setDraft(saved);setMessage('Changes discarded.')}}>Discard changes</button><button className="at-primary" disabled={locked||!dirty} onClick={()=>void save()}>{saving?'Saving…':'Save attendance'}</button></div></div>
  </>:<>
   {dirty&&<p className="at-note" role="status">Daily check-in has unsaved changes. Reports reflect saved records only.</p>}
   {invalidRange?<p className="at-error" role="alert">The start date must be before or equal to the end date.</p>:historyBusy||rosterBusy?<p role="status">Loading attendance history…</p>:historyError?<p role="alert" className="at-error">Could not load history: {historyError}</p>:!rosterError&&<>
    <div className="at-stats"><Stat label="Logged attendance" value={reportTotals.total}/><Stat label="Present" value={reportTotals.present} tone="present"/><Stat label="Late" value={reportTotals.late} tone="late"/><Stat label="Absent" value={reportTotals.absent} tone="absent"/><Stat label="Attendance rate" value={reportTotals.rate===null?'—':reportTotals.rate+'%'}/></div>
    <section className="at-panel"><div className="at-heading"><div><h2>Athlete attendance</h2><p>Present and late count as attended; unmarked dates are excluded. Select an athlete to see daily records.</p></div><label>Sort by<select value={sort} onChange={e=>setSort(e.target.value as 'name'|'rate')}><option value="name">Last name</option><option value="rate">Attendance rate</option></select></label></div>
    {report.length===0?<p>No athletes match the filters.</p>:<div className="at-report">{report.map(a=><details key={a.id}><summary><div className="at-name"><strong>{a.first_name} {a.last_name}</strong><small>{a.team_level||'No team assigned'}</small></div><div className="at-report-stats"><span>Present <b>{a.present}</b></span><span>Late <b>{a.late}</b></span><span>Absent <b>{a.absent}</b></span><span>Records <b>{a.total}</b></span><span className="at-rate">Rate <b>{a.rate===null?'—':a.rate+'%'}</b></span></div></summary>{a.records.length?<div className="at-records">{a.records.map((r,i)=><div key={r.id||r.attendance_date+i}><time>{r.attendance_date}</time><StatusBadge status={r.status}/><button disabled={saving} onClick={()=>{if(dirty&&!window.confirm('Discard unsaved daily attendance changes?'))return;if(dirty)setDraft(saved);setDate(r.attendance_date);setView('daily');setSearch(a.first_name+' '+a.last_name);setMessage('')}}>Edit date</button></div>)}</div>:<p className="at-note">No attendance records in this date range.</p>}</details>)}</div>}
    </section>
   </>}
  </>}
 </main>
}
