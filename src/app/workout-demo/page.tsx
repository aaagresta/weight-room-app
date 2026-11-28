'use client'
import { useState } from 'react'

const sets = [
 {name:'Bench Press',set:1,reps:5,target:135},
 {name:'Bench Press',set:2,reps:5,target:145},
 {name:'Back Squat',set:1,reps:5,target:185},
 {name:'Back Squat',set:2,reps:5,target:195},
]
export default function WorkoutDemo(){
 const [index,setIndex]=useState(0)
 const [entries,setEntries]=useState<Record<number,{weight:string,reps:string}>>({})
 const [saved,setSaved]=useState<Record<number,{weight:string,reps:string}>>({})
 const [submitted,setSubmitted]=useState(false)
 const item=sets[index]
 const entry=entries[index]||{weight:String(item.target),reps:String(item.reps)}
 const count=Object.keys(saved).length
 const valid=entry.weight.trim()!==''&&entry.reps.trim()!==''&&Number.isFinite(Number(entry.weight))&&Number(entry.weight)>=0&&Number.isInteger(Number(entry.reps))&&Number(entry.reps)>=0
 function save(){
  if(!valid||submitted)return
  const next={...saved,[index]:entry};setSaved(next)
  const upcoming=sets.findIndex((_,i)=>i>index&&!next[i])
  const remaining=sets.findIndex((_,i)=>!next[i])
  if(upcoming>=0||remaining>=0)setIndex(upcoming>=0?upcoming:remaining)
 }
 return <main style={{minHeight:'100vh',background:'#f3f5f8',color:'#14233c',fontFamily:'Arial,sans-serif'}}>
 <header style={{background:'#10233f',color:'white',borderBottom:'4px solid #eab83e',padding:'18px 24px',fontWeight:800}}>VCS <span style={{color:'#eab83e'}}>EAGLE STRENGTH</span></header>
 <div style={{maxWidth:1280,margin:'auto',padding:20}}>
 <p style={{fontSize:12,fontWeight:700,color:'#536278'}}>INTERACTIVE DEMO · SAMPLE DATA ONLY</p>
 <h1 style={{fontSize:30,marginBottom:4}}>My Workout</h1><p>Varsity · Offseason Strength</p>
 <section style={card}><strong>{count} of {sets.length} sets saved</strong><progress value={count} max={sets.length} style={{width:'100%',accentColor:'#d6a62c',marginTop:10}}/></section>
 {submitted?<section style={card}><h2>✓ Workout submitted</h2><p>All four sample sets have been logged. No real player data was changed.</p><button style={primary} onClick={()=>{setSubmitted(false);setSaved({});setEntries({});setIndex(0)}}>Restart demo</button></section>:<>
 <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,340px),1fr))',gap:16,alignItems:'start'}}>
 <section style={card}><p style={{fontSize:12,color:'#536278'}}>SET {index+1} OF {sets.length} · {saved[index]?'SAVED':'IN PROGRESS'}</p><h2>{item.name}</h2><p>Set {item.set} · {item.reps} target reps · {item.target} lbs recommended</p>
 <label style={label}>Weight (lbs)<input style={field} type="number" min="0" step="any" value={entry.weight} onChange={e=>setEntries({...entries,[index]:{...entry,weight:e.target.value}})}/></label>
 <label style={label}>Reps completed<input style={field} type="number" min="0" value={entry.reps} onChange={e=>setEntries({...entries,[index]:{...entry,reps:e.target.value}})}/></label>
 <button style={{...primary,opacity:valid?1:.5}} disabled={!valid} onClick={save}>{saved[index]?'Update set & continue':'Complete set & continue'}</button>
 </section>
 <section style={card}><h3>Workout checklist</h3>{sets.map((s,i)=><button key={i} onClick={()=>setIndex(i)} style={{display:'block',width:'100%',textAlign:'left',padding:12,marginBottom:6,border:'1px solid '+(i===index?'#d6a62c':'#dbe1e9'),borderRadius:7,background:'white',color:'#14233c',cursor:'pointer'}}>{saved[i]?'✓':'○'} {s.name} · Set {s.set}{saved[i]?' · '+saved[i].weight+' lbs × '+saved[i].reps:''}</button>)}</section>
 </div>
 <button disabled={count!==sets.length} style={{...primary,opacity:count===sets.length?1:.45}} onClick={()=>setSubmitted(true)}>Submit Workout</button><p style={{fontSize:13,color:'#536278'}}>Save each set, then submit the whole workout when finished.</p>
 </>}
 </div></main>
}
const card={background:'white',border:'1px solid #dbe1e9',borderRadius:12,padding:20,marginBottom:16}
const primary={background:'#eab83e',color:'#10233f',fontWeight:800,border:0,borderRadius:8,padding:14,width:'100%',cursor:'pointer'}
const label={display:'block',fontWeight:700,marginBottom:14}
const field={display:'block',width:'100%',boxSizing:'border-box' as const,padding:12,border:'1px solid #cbd5e1',borderRadius:8,marginTop:6,fontSize:18,color:'#14233c',background:'white'}
