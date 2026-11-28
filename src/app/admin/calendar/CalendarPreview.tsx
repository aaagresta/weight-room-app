'use client'
import {useEffect,useState} from 'react'
import type {FormEvent} from 'react'
import {supabase} from '@/lib/supabase'
type EventItem={id:string;title:string;start:string;end:string;time:string;location:string;category:string;notes:string;audience:'everyone'|'coaches'}
const categories:Record<string,string>={Lifting:'#164e96',Practice:'#166534',Game:'#9a3412',Meeting:'#6b21a8',Camp:'#854d0e',Other:'#475569'}
type EventRow={id:string;title:string;start_date:string;end_date:string;start_time:string|null;location:string;category:string;notes:string;audience:'everyone'|'coaches'}
const dateKey=(d:Date)=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
const blank=(day:string):EventItem=>({id:'',title:'',start:day,end:day,time:'',location:'',category:'Lifting',notes:'',audience:'everyone'})
export default function CalendarPreview({editable=true}:{editable?:boolean}){
 const [month,setMonth]=useState(()=>new Date())
 const [events,setEvents]=useState<EventItem[]>([])
 const [ready,setReady]=useState(false)
 const [draft,setDraft]=useState<EventItem|null>(null)
 const [selected,setSelected]=useState<EventItem|null>(null)
 const [message,setMessage]=useState('')
 const [busy,setBusy]=useState(false)
 const [loadError,setLoadError]=useState(false)
 async function load(){
  const {data,error}=await supabase.from('team_calendar_events').select('id,title,start_date,end_date,start_time,location,category,notes,audience').order('start_date')
  if(error){setMessage('Unable to load shared calendar: '+error.message);setLoadError(true);setReady(true);return}
  setEvents(((data||[]) as EventRow[]).map(r=>({id:r.id,title:r.title,start:r.start_date,end:r.end_date,time:r.start_time?.slice(0,5)||'',location:r.location,category:r.category,notes:r.notes,audience:r.audience})))
  setLoadError(false);setReady(true)
 }
 useEffect(()=>{void load()},[])
 const y=month.getFullYear(),m=month.getMonth()
 const first=new Date(y,m,1),last=new Date(y,m+1,0)
 const days=Array.from({length:Math.ceil((first.getDay()+last.getDate())/7)*7},(_,i)=>new Date(y,m,1-first.getDay()+i))
 const today=dateKey(new Date())
 const monthStart=dateKey(first),monthEnd=dateKey(last)
 const monthly=events.filter(e=>e.start<=monthEnd&&e.end>=monthStart).sort((a,b)=>(a.start+a.time).localeCompare(b.start+b.time))
 async function save(e:FormEvent){
  e.preventDefault();if(!draft||!editable||busy||loadError)return
  if(!draft.title.trim()||draft.end<draft.start){setMessage('Enter a title and valid date range.');return}
  setBusy(true);setMessage('')
  const row={title:draft.title.trim(),start_date:draft.start,end_date:draft.end,start_time:draft.time||null,location:draft.location,category:draft.category,notes:draft.notes,audience:draft.audience}
  try{
   const result=draft.id?await supabase.from('team_calendar_events').update(row).eq('id',draft.id).select('id').single():await supabase.from('team_calendar_events').insert(row).select('id').single()
   if(result.error)throw result.error
   setDraft(null);setSelected(null);setMessage('Event saved to the shared calendar.');await load()
  }catch(e){setMessage('Unable to save event: '+(e instanceof Error?e.message:((e as {message?:string})?.message||'Unknown error')))}
  finally{setBusy(false)}
 }
 async function remove(id:string){
  if(!editable||busy||loadError||!confirm('Delete this event from the shared team calendar?'))return
  setBusy(true)
  try{const {error}=await supabase.from('team_calendar_events').delete().eq('id',id).select('id').single();if(error)throw error;setSelected(null);setDraft(null);setMessage('Event deleted.');await load()}
  catch(e){setMessage('Unable to delete event: '+((e as {message?:string})?.message||'Unknown error'))}
  finally{setBusy(false)}
 }
 function field(k:Exclude<keyof EventItem,'audience'>,v:string){setDraft(d=>d?{...d,[k]:v,...(k==='start'&&v>d.end?{end:v}:{})}:d)}
 if(!ready)return <p>Loading calendar…</p>
 return <main className="ec"><header className="ec-hero"><div><small>EAGLE STRENGTH • TEAM SCHEDULE</small><h1>Team Calendar</h1><p>Plan ahead and keep everyone on the same page.</p></div>{editable&&<button className="ec-gold" disabled={busy||loadError} onClick={()=>{setDraft(blank(today));setSelected(null)}}>+ Add event</button>}</header>
 <p className="ec-note">Shared team calendar • All times are Eastern. {editable?'Choose who can view each event.':'Showing events shared with players.'} <button onClick={()=>void load()}>Refresh</button></p>
 <div className="ec-tools"><h2>{month.toLocaleDateString('en-US',{month:'long',year:'numeric'})}</h2><div><button aria-label="Previous month" onClick={()=>setMonth(new Date(y,m-1,1))}>‹</button> <button onClick={()=>setMonth(new Date())}>Today</button> <button aria-label="Next month" onClick={()=>setMonth(new Date(y,m+1,1))}>›</button></div></div>
 <div className="ec-legend">{Object.entries(categories).map(([name,color])=><span key={name} style={{color}}><b>●</b> {name}</span>)}</div>
 <div className="ec-scroll"><div className="ec-grid">{['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d=><div className="ec-week" key={d}>{d}</div>)}{days.map(d=>{const day=dateKey(d);return <div key={day} className={'ec-day '+(d.getMonth()!==m?'ec-out ':'')+(day===today?'ec-today':'')}><button className="ec-date" disabled={!editable} aria-label={'Add event on '+day} onClick={()=>{setDraft(blank(day));setSelected(null)}}>{d.getDate()}{editable&&<span> +</span>}</button>{events.filter(e=>e.start<=day&&e.end>=day).sort((a,b)=>a.time.localeCompare(b.time)).map(e=><button className="ec-event" key={e.id} style={{background:categories[e.category]||categories.Other}} onClick={()=>{setSelected(e);setDraft(null)}}>{e.time&&e.start===day?e.time+' ':''}{e.title}{editable&&e.audience==='coaches'?' · Staff':''}</button>)}</div>})}</div></div>
 <div className="ec-bottom"><section><h2>Events this month</h2>{monthly.length===0?<p>No events scheduled.</p>:monthly.map(e=><button className="ec-list" key={e.id} onClick={()=>{setSelected(e);setDraft(null)}}><strong style={{color:categories[e.category]}}>{e.title}</strong><small>{e.start}{e.end!==e.start?' – '+e.end:''} {e.time} {e.location}</small></button>)}</section>
 <section id="event-details"><h2>{draft?(draft.id?'Edit event':'Create event'):'Event details'}</h2>{message&&<p role="status">{message}</p>}{draft&&editable?<form onSubmit={save}><label>Event title<input required maxLength={120} value={draft.title} onChange={e=>field('title',e.target.value)}/></label><div className="ec-pair"><label>Start date<input required type="date" value={draft.start} onChange={e=>field('start',e.target.value)}/></label><label>End date<input required type="date" min={draft.start} value={draft.end} onChange={e=>field('end',e.target.value)}/></label></div><div className="ec-pair"><label>Start time (optional)<input type="time" value={draft.time} onChange={e=>field('time',e.target.value)}/></label><label>Category<select value={draft.category} onChange={e=>field('category',e.target.value)}>{Object.keys(categories).map(c=><option key={c}>{c}</option>)}</select></label></div><label>Visibility<select value={draft.audience} onChange={e=>setDraft(d=>d?{...d,audience:e.target.value==='coaches'?'coaches':'everyone'}:d)}><option value="everyone">Coaches and players</option><option value="coaches">Coaches only</option></select></label><label>Location<input maxLength={300} value={draft.location} onChange={e=>field('location',e.target.value)}/></label><label>Details<textarea maxLength={5000} value={draft.notes} onChange={e=>field('notes',e.target.value)}/></label><button className="ec-gold" disabled={busy||loadError} type="submit">{busy?'Saving…':'Save event'}</button> <button type="button" onClick={()=>setDraft(null)}>Cancel</button></form>:selected?<><h3>{selected.title}</h3><p>{selected.start} – {selected.end} {selected.time}</p><p>{selected.category} • {selected.location||'Location not specified'}</p><p>{selected.notes}</p>{editable&&<p>Visibility: {selected.audience==='coaches'?'Coaches only':'Coaches and players'}</p>}{editable&&<><button onClick={()=>setDraft({...selected})}>Edit</button> <button disabled={busy||loadError} onClick={()=>void remove(selected.id)}>Delete</button></>}</>:<p>Select an event to see details{editable?', or select a date to add one':''}.</p>}</section></div>
 <style jsx global>{`
 .ec{font-family:Arial,sans-serif;color:#10233f;background:#f3f5f8;padding:clamp(12px,2vw,28px);border-radius:12px;max-width:1920px;margin:auto;box-sizing:border-box}.ec *{box-sizing:border-box}.ec-hero{background:#10233f;color:white;border-bottom:4px solid #eab83e;padding:24px;border-radius:10px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}.ec-hero small{color:#eab83e;font-weight:800;letter-spacing:1px}.ec-hero h1{margin:8px 0;font-size:32px}.ec-hero p{margin:0;color:#dbe5f0}.ec button{cursor:pointer;border:1px solid #cbd5e1;border-radius:6px;padding:8px 12px;background:white;color:#10233f;font-weight:700}.ec button:focus-visible{outline:3px solid #b88b13}.ec button.ec-gold{background:#eab83e;border-color:#eab83e;color:#10233f}.ec-note{font-size:13px;color:#536278}.ec-tools{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap}.ec-legend{display:flex;gap:14px;flex-wrap:wrap;font-size:13px;margin:8px 0 16px}.ec-scroll{overflow-x:auto}.ec-grid{display:grid;grid-template-columns:repeat(7,minmax(100px,1fr));min-width:700px;background:#dbe1e9;gap:1px;border:1px solid #dbe1e9;border-radius:8px;overflow:hidden}.ec-week{background:#10233f;color:white;text-align:center;padding:10px;font-weight:700}.ec-day{background:white;min-height:110px;padding:5px;min-width:0}.ec-out{background:#e8edf3}.ec-today{box-shadow:inset 0 0 0 2px #eab83e}.ec button.ec-date{display:block;border:0;background:transparent;padding:4px;width:100%;text-align:left}.ec-date span{float:right;color:#64748b}.ec button.ec-event{display:block;width:100%;color:white;border:0;text-align:left;font-size:12px;margin:3px 0;padding:5px;overflow-wrap:anywhere}.ec-bottom{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:18px}.ec-bottom section{background:white;padding:18px;border:1px solid #dbe1e9;border-radius:8px;min-width:0}.ec-bottom h2{margin-top:0;font-size:20px}.ec button.ec-list{width:100%;display:block;text-align:left;margin:6px 0}.ec-list small{display:block;margin-top:4px}.ec label{display:block;font-size:13px;font-weight:700;margin:10px 0}.ec input,.ec select,.ec textarea{display:block;width:100%;padding:9px;border:1px solid #cbd5e1;border-radius:5px;color:#10233f;background:white;margin-top:5px}.ec-pair{display:grid;grid-template-columns:1fr 1fr;gap:10px}@media(max-width:700px){.ec-bottom,.ec-pair{grid-template-columns:1fr}.ec-day{min-height:85px}}
 `}</style></main>
}
