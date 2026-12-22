import test from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
// Next.js resolves extensionless TS imports. Mirror that for Node's native
// TypeScript test runner, without changing production module resolution.
registerHooks({
 resolve(specifier,context,nextResolve){
  if(specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier)&&context.parentURL?.endsWith('.ts'))return nextResolve(specifier+'.ts',context)
  return nextResolve(specifier,context)
 }
})
const {plateGroupingStations,balancedGroupSizes,assignBalanced,assignByPlates,buildGroupingProfiles,plateMoves,representativeTargets}=await import('../src/lib/smart-groups.ts')
const {calculatePlates,defaultPlateConfig}=await import('../src/lib/plate-calculator.ts')
const {targetLoad,buildTimeline,DEFAULT_TIMING,initialClock}=await import('../src/lib/live-training.ts')

const cfg=defaultPlateConfig()
const athlete=n=>({id:String(n),first_name:'Athlete',last_name:String(n).padStart(2,'0'),team_level:'Varsity'})
const group=n=>({id:'group-'+n,name:'Group '+n,players:[]})
const set=(maxLift,percent=100,setNumber=1)=>({setNumber,targetReps:5,useMax:true,percent,maxLift})
const exercise=(name,sets,mode='weighted')=>({name,mode,sets})
const workout=exercises=>({id:'workout',workout_date:'2026-12-21',team_level:'Varsity',title:'Test',workout_data:{exercises}})
const bench=exercise('Bench Press',[set('Bench Press'),set('Bench Press',80,2)])
const squat=exercise('Back Squat',[set('Back Squat')])
const db=exercise('Dumbbell Bench Press',[set('DB Bench')])
const plateRaise=exercise('Plate Raise',[set('Plate Raise')])
const players=Array.from({length:8},(_,i)=>athlete(i+1))

test('every max-based set for each enabled barbell lift is included; other exercises and manual loads are excluded',()=>{
 const w=workout([bench,squat,db,plateRaise,exercise('Sprint',[set('Sprint')],'timed'),exercise('Deadlift',[{...set('Deadlift'),useMax:false}])])
 const stations=plateGroupingStations(w,cfg)
 assert.deepEqual(stations.map(s=>[s.exercise.name,s.set.setNumber]),[['Bench Press',1],['Bench Press',2],['Back Squat',1]])
 assert.deepEqual(representativeTargets(stations),[0,2])
 const adjusted={...cfg,exercises:{0:{enabled:false},3:{enabled:true,barWeight:35}}}
 assert.deepEqual(plateGroupingStations(w,adjusted).map(s=>s.exercise.name),['Back Squat','Plate Raise'])
})
test('headcount balance handles uneven and excess groups without duplicate assignments',()=>{
 assert.deepEqual(balancedGroupSizes(11,4),[3,3,3,2])
 assert.deepEqual(balancedGroupSizes(2,4),[1,1,0,0])
 const result=assignBalanced([...players,players[0]],[group(1),group(2),group(3)])
 assert.deepEqual(result.map(g=>g.players.length),[3,3,2])
 assert.equal(new Set(result.flatMap(g=>g.players.map(p=>p.id))).size,8)
})
test('smart assignment considers all barbell lifts even if the first lift cannot distinguish athletes',()=>{
 const w=workout([bench,squat,db])
 // Bench is identical. Squat is varied in deliberately mixed roster order.
 const squatLoads=[145,315,155,325,165,335,175,345]
 const maxes=Object.fromEntries(players.map((p,i)=>[p.id,{'bench press':200,'back squat':squatLoads[i],'db bench':1000-i*100}]))
 const stations=plateGroupingStations(w,cfg)
 const plan=assignByPlates(players,[group(1),group(2)],stations,cfg,maxes)
 assert.equal(plan.comparable,true)
 assert.deepEqual(plan.groups.map(g=>g.players.length),[4,4])
 const groupedLoads=plan.groups.map(g=>g.players.map(p=>maxes[p.id]['back squat']).sort((a,b)=>a-b)).sort((a,b)=>a[0]-b[0])
 assert.deepEqual(groupedLoads,[[145,155,165,175],[315,325,335,345]])
 assert.deepEqual(plan.groups.map(g=>g.id),['group-1','group-2'])
 // The selected non-barbell exercise cannot change the grouping.
 const altered=Object.fromEntries(players.map((p,i)=>[p.id,{...maxes[p.id],'db bench':i*10000}]))
 assert.deepEqual(assignByPlates(players,[group(1),group(2)],stations,cfg,altered).groups,plan.groups)
})
test('missing maxes and impossible loads are flagged and spread without inventing zero loads',()=>{
 const stations=plateGroupingStations(workout([exercise('Bench Press',[set('Bench Press')])]),cfg)
 const maxes={'1':{'bench press':135},'2':{'bench press':145},'3':{'bench press':225},'4':{'bench press':235},'5':{'bench press':35}}
 const plan=assignByPlates(players,[group(1),group(2),group(3)],stations,cfg,maxes)
 assert.equal(plan.comparable,true)
 assert.deepEqual(plan.groups.map(g=>g.players.length),[3,3,2])
 assert.equal(plan.profiles['5'].checks,1)
 assert.equal(plan.profiles['6'].missing,1)
 assert.equal(plan.profiles['6'].targets[0].weight,null)
 assert.equal(new Set(plan.groups.flatMap(g=>g.players.map(p=>p.id))).size,8)
 const unknownCounts=plan.groups.map(g=>g.players.filter(p=>!plan.profiles[p.id].exact).length)
 assert.ok(Math.max(...unknownCounts)-Math.min(...unknownCounts)<=1)
 assert.equal(assignByPlates(players,[group(1),group(2)],stations,cfg,{}).comparable,false)
})
test('plate profiles use the identical rounded max percentages and configured bar as the TV',()=>{
 const stations=plateGroupingStations(workout([bench]),{...cfg,exercises:{0:{enabled:true,barWeight:35}}})
 const maxes={'1':{'bench press':265}}
 const config={...cfg,exercises:{0:{enabled:true,barWeight:35}}}
 const [profile]=buildGroupingProfiles([players[0]],stations,config,maxes)
 assert.equal(profile.targets[1].weight,targetLoad({maxes,loads:{}},players[0],stations[1]).weight)
 assert.equal(profile.targets[1].result.barWeight,35)
 assert.equal(profile.targets[1].status,'exact')
 assert.equal(plateMoves(calculatePlates(135,45,cfg.plates),calculatePlates(185,45,cfg.plates)),1)
})
test('preparing an evenly sized plan still gives each athlete one turn per prescribed set',()=>{
 const w=workout([bench,squat])
 const maxes=Object.fromEntries(players.map((p,i)=>[p.id,{'bench press':135+i*15,'back squat':185+i*20}]))
 const plan=assignByPlates(players,[group(1),group(2),group(3)],plateGroupingStations(w,cfg),cfg,maxes)
 const base={version:1,workout:w,groups:plan.groups,defaults:DEFAULT_TIMING,blockTiming:{},autoBlocks:false,maxes,loads:{},plateConfig:cfg}
 const steps=buildTimeline(base)
 assert.ok(steps.length>0)
 assert.equal(initialClock(steps).index,0)
 assert.equal(steps.filter(s=>s.phase==='work').length,9)
})
