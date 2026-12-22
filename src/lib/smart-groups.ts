import {blocksOf,targetLoad,isWeight,type Athlete,type Station,type TrainingGroup,type Workout,type SessionData} from './live-training'
import {calculatePlates,exerciseEquipment,type PlateConfig,type PlateResult} from './plate-calculator'

export type GroupingTarget = {weight:number|null;result:PlateResult|null;status:'exact'|'missing'|'check'}
export type GroupingProfile = {athlete:Athlete;targets:GroupingTarget[];exact:number;missing:number;checks:number;score:number}
export type SmartGrouping = {groups:TrainingGroup[];stations:Station[];profiles:Record<string,GroupingProfile>;comparable:boolean}
type Maxes=SessionData['maxes']

/** Only percentage-based prescriptions on exercises explicitly configured for
 * barbell plates are relevant. A manual load has no reliable draft target. */
export function plateGroupingStations(workout:Workout|undefined,config:PlateConfig):Station[]{
 if(!workout)return []
 return blocksOf(workout).flatMap(block=>block.exercises.flatMap(exercise=>{
  if(!isWeight(exercise)||!exerciseEquipment(config,exercise).enabled)return []
  return exercise.sets.filter(set=>set.useMax&&Number.isFinite(set.percent)&&Number(set.percent)>0).map(set=>({exercise,set}))
 }))
}
export function balancedGroupSizes(total:number,requested:number):number[]{
 const n=Math.max(1,Math.min(12,Math.floor(requested)||1))
 const active=Math.min(n,total)
 if(active===0)return Array(n).fill(0)
 return Array.from({length:n},(_,i)=>i>=active?0:Math.floor(total/active)+(i<total%active?1:0))
}
function uniquePlayers(players:Athlete[]):Athlete[]{return [...new Map(players.map(p=>[p.id,p])).values()]}
function athleteOrder(a:Athlete,b:Athlete){return a.last_name.localeCompare(b.last_name)||a.first_name.localeCompare(b.first_name)||a.id.localeCompare(b.id)}
export function assignBalanced(players:Athlete[],templates:TrainingGroup[]):TrainingGroup[]{
 const groups=templates.map(g=>({...g,players:[] as Athlete[]}))
 if(!groups.length)return []
 uniquePlayers(players).forEach((player,i)=>groups[i%groups.length].players.push(player))
 return groups
}
export function buildGroupingProfiles(players:Athlete[],stations:Station[],config:PlateConfig,maxes:Maxes):GroupingProfile[]{
 const cache=new Map<string,PlateResult>()
 const profiles=uniquePlayers(players).map(athlete=>{
  const targets=stations.map(station=>{
   const {weight}=targetLoad({maxes,loads:{}},athlete,station)
   if(weight===null)return {weight:null,result:null,status:'missing' as const}
   const {barWeight}=exerciseEquipment(config,station.exercise)
   const key=barWeight+'|'+weight
   let result=cache.get(key)
   if(!result){result=calculatePlates(weight,barWeight,config.plates);cache.set(key,result)}
   return {weight,result,status:result.exact?'exact' as const:'check' as const}
  })
  return {athlete,targets,exact:targets.filter(t=>t.status==='exact').length,missing:targets.filter(t=>t.status==='missing').length,checks:targets.filter(t=>t.status==='check').length,score:0}
 })
 // Each prescribed set contributes a normalized weight score rather than
 // permitting the heaviest lift to overwhelm lighter barbell exercises.
 const ranges=stations.map((_,i)=>{
  const loads=profiles.flatMap(p=>p.targets[i].status==='exact'?[p.targets[i].weight!]:[])
  return {min:Math.min(...loads),max:Math.max(...loads)}
 })
 for(const profile of profiles){
  const scores=profile.targets.flatMap((target,i)=>{
   if(target.status!=='exact')return []
   const {min,max}=ranges[i]
   return [max>min?(target.weight!-min)/(max-min):.5]
  })
  profile.score=scores.length?scores.reduce((sum,v)=>sum+v,0)/scores.length:0
 }
 return profiles
}
/** Number of individual plates added/removed per side. The TV's exact plate
 * breakdown is the same representation used for grouping. */
export function plateMoves(a:PlateResult,b:PlateResult):number{
 const counts=new Map<number,number>()
 for(const p of a.plates)counts.set(p.weight,p.count)
 for(const p of b.plates)counts.set(p.weight,(counts.get(p.weight)||0)-p.count)
 return [...counts.values()].reduce((sum,v)=>sum+Math.abs(v),0)
}
function comparison(a:GroupingProfile,b:GroupingProfile):number|null{
 let cost=0,sets=0
 for(let i=0;i<a.targets.length;i++){
  const x=a.targets[i],y=b.targets[i]
  if(x.status!=='exact'||y.status!=='exact'||!x.result||!y.result)continue
  // Prefer fewer plate handling operations; weight difference breaks ties
  // and avoids ranking very different loads as equally similar.
  cost+=plateMoves(x.result,y.result)+Math.abs(x.weight!-y.weight!)/45
  sets++
 }
 return sets?cost/sets:null
}
function improveOrder(list:GroupingProfile[],distance:(a:GroupingProfile,b:GroupingProfile)=>number){
 if(list.length<4)return list
 const ordered=list.slice()
 // A bounded two-opt pass over the repeating turn order. The cost is symmetric
 // so rotation direction (standard vs superset) doesn't change the comparison.
 for(let pass=0;pass<8;pass++){
  let best=1e-9,start=-1,end=-1
  for(let i=0;i<ordered.length-2;i++)for(let j=i+2;j<ordered.length;j++){
   if(i===0&&j===ordered.length-1)continue
   const a=ordered[i],b=ordered[i+1],c=ordered[j],d=ordered[(j+1)%ordered.length]
   const savings=distance(a,b)+distance(c,d)-distance(a,c)-distance(b,d)
   if(savings>best){best=savings;start=i+1;end=j}
  }
  if(start<0)break
  ordered.splice(start,end-start+1,...ordered.slice(start,end+1).reverse())
 }
 return ordered
}
export function assignByPlates(players:Athlete[],templates:TrainingGroup[],stations:Station[],config:PlateConfig,maxes:Maxes):SmartGrouping{
 const profiles=buildGroupingProfiles(players,stations,config,maxes)
 const result:SmartGrouping={groups:templates.map(g=>({...g,players:[]})),stations,profiles:Object.fromEntries(profiles.map(p=>[p.athlete.id,p])),comparable:false}
 if(!templates.length)return result
 const sizes=balancedGroupSizes(profiles.length,templates.length)
 const unknown=profiles.filter(p=>!p.exact).sort((a,b)=>athleteOrder(a.athlete,b.athlete))
 const known=profiles.filter(p=>p.exact).sort((a,b)=>a.score-b.score||athleteOrder(a.athlete,b.athlete))
 const missingSlots=templates.map(()=>[] as GroupingProfile[])
 // Unknown loads are not zero-pound loads. Distribute them over the available
 // groups and retain a distinct warning rather than manufacturing a rank.
 for(const profile of unknown){
  const available=sizes.map((size,i)=>({i,size,missing:missingSlots[i].length})).filter(g=>g.missing<g.size)
   .sort((a,b)=>a.missing-b.missing||(b.size-b.missing)-(a.size-a.missing)||a.i-b.i)
  if(available.length)missingSlots[available[0].i].push(profile)
 }
 let offset=0
 const assigned=sizes.map((size,i)=>{
  const count=size-missingSlots[i].length
  const slice=known.slice(offset,offset+count);offset+=count;return slice
 })
 // For very large rosters the sorted, balanced grouping is retained rather
 // than spending unbounded time on local improvement.
 if(known.length>120){
  result.comparable=stations.some((_,i)=>known.filter(p=>p.targets[i].status==='exact').length>=2)
  result.groups=result.groups.map((g,i)=>({...g,players:[...assigned[i],...missingSlots[i]].map(p=>p.athlete)}))
  return result
 }
 const index=new Map(known.map((p,i)=>[p.athlete.id,i]))
 const matrix=known.map(()=>new Float64Array(known.length))
 let fallback=0
 for(let i=0;i<known.length;i++)for(let j=i+1;j<known.length;j++){
  const value=comparison(known[i],known[j])
  if(value!==null){result.comparable=true;fallback=Math.max(fallback,value)}
  matrix[i][j]=matrix[j][i]=value??-1
 }
 // No common known target is not proof of equal strength.
 const distance=(a:GroupingProfile,b:GroupingProfile)=>{
  const cost=matrix[index.get(a.athlete.id)!][index.get(b.athlete.id)!]
  return cost<0?fallback+1:cost
 }
 // Preserve each group's capacity. Improve the initial sorted clusters by
 // swapping pairs only when doing so reduces within-group plate/load difference.
 for(let pass=0;pass<12&&result.comparable;pass++){
  let best=1e-9,gi=-1,gj=-1,pi=-1,pj=-1
  for(let i=0;i<assigned.length;i++)for(let j=i+1;j<assigned.length;j++){
   const a=assigned[i],b=assigned[j]
   for(let ai=0;ai<a.length;ai++)for(let bi=0;bi<b.length;bi++){
    const x=a[ai],y=b[bi]
    let gain=0
    for(let k=0;k<a.length;k++)if(k!==ai)gain+=distance(x,a[k])-distance(y,a[k])
    for(let k=0;k<b.length;k++)if(k!==bi)gain+=distance(y,b[k])-distance(x,b[k])
    if(gain>best){best=gain;gi=i;gj=j;pi=ai;pj=bi}
   }
  }
  if(gi<0)break
  ;[assigned[gi][pi],assigned[gj][pj]]=[assigned[gj][pj],assigned[gi][pi]]
 }
 result.groups=result.groups.map((g,i)=>{
  const ranked=assigned[i].sort((a,b)=>a.score-b.score||athleteOrder(a.athlete,b.athlete))
  return {...g,players:[...improveOrder(ranked,distance),...missingSlots[i]].map(p=>p.athlete)}
 })
 return result
}
export function representativeTargets(stations:Station[]):number[]{
 const seen=new Set<number>()
 return stations.flatMap((s,i)=>{if(seen.has(s.exercise.index))return [];seen.add(s.exercise.index);return [i]})
}
