import {representativeTargets,type SmartGrouping,type GroupingProfile} from '@/lib/smart-groups'
import type {Station,TrainingGroup} from '@/lib/live-training'

function targetLabel(station:Station){
 return station.exercise.name+' · S'+station.set.setNumber
}
export function DraftAthleteTargets({profile,stations}:{profile:GroupingProfile|undefined;stations:Station[]}){
 if(!profile)return <small className="es-smart-targets">Not evaluated</small>
 const reps=representativeTargets(stations),labels=reps.map(i=>{
  const t=profile.targets[i],s=stations[i]
  return s.exercise.name+' S'+s.set.setNumber+': '+(t.status==='exact'?t.weight+' lb':t.status==='missing'?'Max missing':'Check load')
 })
 return <small className={'es-smart-targets'+(profile.missing||profile.checks?' needs-check':'')} title={labels.join(' · ')}>
  {labels.slice(0,2).join(' · ')}{labels.length>2?' · +'+(labels.length-2)+' lifts':''}
  {(profile.missing>0||profile.checks>0)&&<span className="es-smart-warning">{profile.missing?profile.missing+' missing max target'+(profile.missing===1?'':'s'):''}{profile.missing&&profile.checks?' · ':''}{profile.checks?profile.checks+' load check'+(profile.checks===1?'':'s'):''}</span>}
 </small>
}
export function SmartGroupDetails({plan,groups}:{plan:SmartGrouping;groups:TrainingGroup[]}){
 const profiles=groups.flatMap(g=>g.players.map(p=>plan.profiles[p.id])).filter(Boolean)
 const count=groups.reduce((n,g)=>n+g.players.length,0),known=profiles.filter(p=>p.exact>0).length
 const needsReview=profiles.filter(p=>p.missing>0||p.checks>0).length+count-profiles.length
 const reps=representativeTargets(plan.stations)
 return <details className="es-smart-summary">
  <summary><strong>Plate grouping details</strong><span>{known}/{count} athletes with usable loads · {needsReview} need review</span></summary>
  <p className="es-muted">Ranges below use the first percentage-based set for each barbell exercise. Grouping considers every eligible prescribed set. Missing maxes or non-loadable targets are not treated as zero.</p>
  <div className="es-smart-ranges">{groups.filter(g=>g.players.length).map(g=><section key={g.id}><h3>{g.name} <small>{g.players.length} athletes</small></h3>{reps.map(i=>{
   const values=g.players.flatMap(p=>{const t=plan.profiles[p.id]?.targets[i];return t?.status==='exact'&&t.weight!==null?[t.weight]:[]})
   const min=Math.min(...values),max=Math.max(...values)
   return <div className="es-smart-range" key={i}><span>{targetLabel(plan.stations[i])}</span><strong>{values.length?(min===max?min:min+'–'+max)+' lb':'No known load'}</strong></div>
  })}</section>)}</div>
 </details>
}
