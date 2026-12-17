'use client'
import {useEffect,useState} from 'react'
import {measurementType,measurementTypes,type MeasurementType} from '@/lib/exercise-measurement'
import {safeExerciseVideoUrl} from '@/lib/exercise-video'
import {orderWorkoutSets,workoutBlockLabel,type WorkoutBlock} from '@/lib/workout-blocks'
type Step={name:string;mode:MeasurementType;description:string;videoUrl:string|null;set:number;target:number;weight?:number;block?:WorkoutBlock|null;round?:number|null}
type DemoExercise={name:string;mode?:string;description?:string;videoUrl?:string|null;block?:WorkoutBlock;sets:{target:number;weight?:number}[]}
type Entry={actual:string;weight:string}
const sample:Step[]=[
 {name:'Bench Press',mode:'weighted',description:'Use controlled repetitions and a spotter.',videoUrl:null,set:1,target:5,weight:135},
 {name:'Bench Press',mode:'weighted',description:'Use controlled repetitions and a spotter.',videoUrl:null,set:2,target:5,weight:145},
 {name:'Plank',mode:'timed',description:'Keep a straight line from shoulders to heels.',videoUrl:null,set:1,target:30},
 {name:'Plank',mode:'timed',description:'Keep a straight line from shoulders to heels.',videoUrl:null,set:2,target:30},
 {name:'Stationary Bike',mode:'duration',description:'Maintain a steady pace.',videoUrl:null,set:1,target:60},
 {name:'Sprint',mode:'distance',description:'Accelerate smoothly.',videoUrl:null,set:1,target:40},
 {name:'Push-ups',mode:'reps',description:'Keep your core tight.',videoUrl:null,set:1,target:10},
]
const timed=(x:Step)=>x.mode==='timed'||x.mode==='duration'
const unit=(x:Step)=>timed(x)?'seconds':x.mode==='distance'?'yards':'reps'
const fmt=(s:number)=>String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0')
export default function WorkoutDemo(){
 const [steps,setSteps]=useState(sample)
 const [index,setIndex]=useState(0)
 const [entries,setEntries]=useState<Record<number,Entry>>({})
 const [saved,setSaved]=useState<Record<number,Entry>>({})
 const [submitted,setSubmitted]=useState(false)
 const [ready,setReady]=useState(false)
 const [custom,setCustom]=useState(false)
 const [left,setLeft]=useState(sample[0].target)
 const [deadline,setDeadline]=useState<number|null>(null)
 const [timerStarted,setTimerStarted]=useState(false)
 useEffect(()=>{
  try {
    const raw=localStorage.getItem('eagle-mixed-workout-demo-v1')
    if(raw){
      const data=JSON.parse(raw)
      if(Array.isArray(data)){
        const exercises:DemoExercise[]=data.filter(ex=>ex&&Array.isArray(ex.sets)&&typeof ex.name==='string')
        const next:Step[]=orderWorkoutSets<DemoExercise['sets'][number],DemoExercise>(exercises).map(({exercise:ex,set:s,block,round})=>({
          name:ex.name,mode:measurementType(ex.mode),description:typeof ex.description==='string'?ex.description:'',
          videoUrl:safeExerciseVideoUrl(ex.videoUrl),set:ex.sets.indexOf(s)+1,target:Number(s.target),weight:s.weight,block,round
        })).filter(s=>Number.isFinite(s.target)&&s.target>0&&(s.mode==='distance'||Number.isInteger(s.target)))
        if(next.length){setSteps(next);setLeft(next[0].target);setCustom(true)}
      }
    }
  }catch{}
  setReady(true)
 },[])
 const item=steps[index]
 const entry=entries[index]||{actual:timed(item)?'':String(item.target),weight:item.weight===undefined?'':String(item.weight)}
 const count=Object.keys(saved).length
 useEffect(()=>{setDeadline(null);setLeft(item.target);setTimerStarted(false)},[index,item.target])
 useEffect(()=>{if(deadline===null)return;function tick(){const remain=Math.max(0,Math.ceil((deadline!-Date.now())/1000));setLeft(remain);if(remain===0)setDeadline(null)}tick();const handle=window.setInterval(tick,200);return()=>window.clearInterval(handle)},[deadline])
 const valid=entry.actual.trim()!==''&&Number.isFinite(Number(entry.actual))&&Number(entry.actual)>=0&&(item.mode==='distance'||Number.isInteger(Number(entry.actual)))&&(item.mode!=='weighted'||(entry.weight.trim()!==''&&Number.isFinite(Number(entry.weight))&&Number(entry.weight)>=0))
 function update(patch:Partial<Entry>){setEntries(prev=>({...prev,[index]:{...entry,...patch}}))}
 function save(){if(!valid||submitted)return;setDeadline(null);const next={...saved,[index]:entry};setSaved(next);const upcoming=steps.findIndex((_,i)=>i>index&&!next[i]);const remaining=steps.findIndex((_,i)=>!next[i]);if(upcoming>=0||remaining>=0)setIndex(upcoming>=0?upcoming:remaining)}
 function restart(useSample=false){setSubmitted(false);setSaved({});setEntries({});setIndex(0);setDeadline(null);setTimerStarted(false);if(useSample){localStorage.removeItem('eagle-mixed-workout-demo-v1');setSteps(sample);setCustom(false);setLeft(sample[0].target)}else setLeft(steps[0].target)}
 if(!ready)return <p>Loading demo…</p>
 return <main style={{minHeight:'100vh',background:'#f3f5f8',color:'#14233c',fontFamily:'Arial,sans-serif'}}>
 <header style={{background:'#10233f',color:'white',borderBottom:'4px solid #eab83e',padding:'18px 24px',fontWeight:800}}>VCS <span style={{color:'#eab83e'}}>EAGLE STRENGTH</span></header>
 <div style={{maxWidth:1280,margin:'auto',padding:20}}>
 <p style={{fontSize:12,fontWeight:700,color:'#536278'}}>INTERACTIVE DEMO · NO LIVE DATA</p>
 <h1>My Workout</h1><p>{custom?'Your local builder test draft':'Sample mixed workout'}</p><a href="/admin/assign-workout">Return to workout builder</a> {custom&&<button onClick={()=>restart(true)}>Load sample workout</button>}
 <section style={card}><strong>{count} of {steps.length} sets / activities saved</strong><progress value={count} max={steps.length} style={{width:'100%',accentColor:'#d6a62c',marginTop:10}}/></section>
 {submitted?<section style={card}><h2>✓ Workout submitted</h2><p>All sample activities logged. No real player data changed.</p><button style={primary} onClick={()=>restart()}>Restart demo</button></section>:<>
 <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,340px),1fr))',gap:16,alignItems:'start'}}>
 <section style={card}><p style={{fontSize:12,color:'#536278'}}>ACTIVITY {index+1} OF {steps.length} · {saved[index]?'SAVED':'IN PROGRESS'}</p>{item.block&&<p style={{fontSize:13,fontWeight:700,color:'#735719'}}>{workoutBlockLabel(item.block)}{item.round!=null?' · Round '+item.round:''}</p>}<h2>{item.name}</h2><p>{measurementTypes[item.mode]} · {item.mode==='duration'?'':('Set '+item.set+' · ')}{item.target} {unit(item)}{item.weight!==undefined?' · '+item.weight+' lbs recommended':''}</p>
 {item.description&&<p style={{whiteSpace:'pre-wrap'}}>{item.description}</p>}{item.videoUrl&&<a href={item.videoUrl} target="_blank" rel="noopener noreferrer">▶ Watch demonstration</a>}
 {timed(item)&&<section style={{background:'#10233f',color:'white',padding:18,borderRadius:10,margin:'12px 0'}}><div style={{fontSize:46,fontWeight:800,fontVariantNumeric:'tabular-nums'}}>{fmt(left)}</div><div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button disabled={deadline!==null||left===0} onClick={()=>{setTimerStarted(true);setDeadline(Date.now()+left*1000)}}>{timerStarted?'Resume':'Start'}</button><button disabled={deadline===null} onClick={()=>{setLeft(Math.max(0,Math.ceil((deadline!-Date.now())/1000)));setDeadline(null)}}>Pause</button><button onClick={()=>{setDeadline(null);setLeft(item.target);setTimerStarted(false)}}>Reset</button><button disabled={!timerStarted} onClick={()=>{const remaining=deadline===null?left:Math.max(0,Math.ceil((deadline-Date.now())/1000));setDeadline(null);setLeft(remaining);update({actual:String(item.target-remaining)})}}>Log elapsed time</button></div></section>}
 {item.mode==='weighted'&&<label style={label}>Weight (lbs)<input style={field} type="number" min="0" step="any" value={entry.weight} onChange={e=>update({weight:e.target.value})}/></label>}
 <label style={label}>{unit(item)} completed<input style={field} type="number" min="0" step={item.mode==='distance'?'any':'1'} value={entry.actual} onChange={e=>update({actual:e.target.value})}/></label>
 <button style={{...primary,opacity:valid?1:.5}} disabled={!valid} onClick={save}>{saved[index]?'Update & continue':'Complete & continue'}</button></section>
 <section style={card}><h3>Workout checklist</h3>{steps.map((s,i)=><button key={i} onClick={()=>setIndex(i)} style={{display:'block',width:'100%',textAlign:'left',padding:12,marginBottom:6,border:'1px solid '+(i===index?'#d6a62c':'#dbe1e9'),borderRadius:7,background:'white',color:'#14233c',cursor:'pointer'}}>{saved[i]?'✓':'○'} {s.block?workoutBlockLabel(s.block)+' · ':''}{s.round!=null?'Round '+s.round+' · ':''}{s.name} · {s.target} {unit(s)}{saved[i]?' · logged '+saved[i].actual+' '+unit(s):''}</button>)}</section></div>
 <button disabled={count!==steps.length} style={{...primary,opacity:count===steps.length?1:.45}} onClick={()=>setSubmitted(true)}>Submit Workout</button><p>Save each activity, then submit the entire workout.</p></>}
 </div></main>
}
const card={background:'white',border:'1px solid #dbe1e9',borderRadius:12,padding:20,marginBottom:16}
const primary={background:'#eab83e',color:'#10233f',fontWeight:800,border:0,borderRadius:8,padding:14,width:'100%',cursor:'pointer'}
const label={display:'block',fontWeight:700,margin:'14px 0'}
const field={display:'block',width:'100%',boxSizing:'border-box' as const,padding:12,border:'1px solid #cbd5e1',borderRadius:8,marginTop:6,fontSize:18,color:'#14233c',background:'white'}

