import test from 'node:test'
import assert from 'node:assert/strict'
import {calculatePlates,defaultPlateConfig,plateBreakdown,plateText,defaultPlateEnabled,exerciseEquipment,validPlateConfig} from '../src/lib/plate-calculator.ts'
import {buildTimeline,blocksOf,initialClock,stationFor,targetLoad,DEFAULT_TIMING} from '../src/lib/live-training.ts'

const defaults=defaultPlateConfig()
const calc=total=>calculatePlates(total,defaults.barWeight,defaults.plates)
const ex=(name,index=0,mode='weighted')=>({name,index,mode,sets:[]})

test('standard loading with a 45 lb bar and the selected plate sizes',()=>{
 assert.equal(plateText(calc(185)),'Per side: 45 + 25 lb')
 assert.equal(plateText(calc(225)),'Per side: 45 × 2 lb')
 assert.equal(plateText(calc(95)),'Per side: 25 lb')
 assert.equal(plateText(calc(50)),'Per side: 2.5 lb')
 assert.equal(plateText(calc(45)),'Bar only · 45 lb')
 for(let total=45;total<=1000;total+=5){
  const result=calc(total)
  assert.equal(result.exact,true)
  assert.equal(result.barWeight+2*result.plates.reduce((sum,p)=>sum+p.weight*p.count,0),total)
 }
})
test('never silently round or suggest an asymmetric or impossible load',()=>{
 for(const total of [0,35,44,46,47.5,45.25,NaN,Infinity,2500]){
  const result=calc(total)
  assert.equal(result.exact,false)
  assert.equal(result.plates.length,0)
 }
})
test('custom bar and plates, exact non-greedy solutions, minimum number of plates',()=>{
 assert.deepEqual(calculatePlates(95,35,[15,10,5]).plates,[{weight:15,count:2}])
 assert.deepEqual(calculatePlates(105,45,[25,15]).plates,[{weight:15,count:2}])
 assert.deepEqual(calculatePlates(47.5,45,[1.25]).plates,[{weight:1.25,count:1}])
 assert.equal(calculatePlates(185,45,[25]).exact,false)
 assert.equal(calculatePlates(45,45,[]).exact,true)
})
test('default recognized barbell exercises only; switches and specialty bar weights',()=>{
 for(const name of ['Bench','Bench Press','Back Squat','Deadlift','Hang Clean','Front Squat','OHP','Barbell Row'])assert.equal(defaultPlateEnabled(ex(name)),true,name)
 for(const name of ['Plate Raise','Glute Bridge','Dumbbell Bench Press','DB Row','Cable Row','Trap Bar Deadlift','Bench Dips'])assert.equal(defaultPlateEnabled(ex(name)),false,name)
 assert.equal(defaultPlateEnabled(ex('Bench',0,'timed')),false)
 assert.equal(plateBreakdown(undefined,ex('Bench'),null),null)
 assert.equal(plateBreakdown(undefined,ex('Plate Raise'),45),null)
 const config={...defaults,exercises:{0:{enabled:false},1:{enabled:true,barWeight:35},2:{enabled:true}}}
 assert.equal(plateBreakdown(config,ex('Bench'),135),null)
 assert.equal(plateText(plateBreakdown(config,ex('Trap Bar Deadlift',1),85)),'Per side: 25 lb')
 assert.equal(exerciseEquipment(config,ex('Trap Bar Deadlift',1)).barWeight,35)
 assert.equal(plateBreakdown(config,ex('Sprint',2,'distance'),100),null)
 assert.equal(validPlateConfig(config),true)
 assert.equal(validPlateConfig({...config,barWeight:0}),false)
 assert.equal(validPlateConfig({...config,plates:[]}),false)
})
test('plate settings preserve the clock and per-athlete prescription during a superset rotation',()=>{
 const players=['one','two','three'].map(id=>({id,first_name:id,last_name:'Player',team_level:'Varsity'}))
 const block={id:'a',name:'Strength',superset:true}
 const exercise=(name)=>({name,mode:'weighted',block,sets:[{setNumber:1,targetReps:5,useMax:true,percent:70,maxLift:'Bench'}]})
 const workout={id:'w',workout_date:'2026-12-21',team_level:'Varsity',title:'Daily',workout_data:{exercises:[exercise('Bench'),exercise('Plate Raise')]}}
 const base={version:1,workout,groups:[{id:'g',name:'Group',players}],defaults:DEFAULT_TIMING,blockTiming:{},autoBlocks:true,maxes:{one:{bench:265},two:{bench:200},three:{bench:100}},loads:{}}
 const timeline=buildTimeline(base),session={...base,clock:initialClock(timeline)},updated={...session,plateConfig:defaults}
 assert.deepEqual(buildTimeline(updated),timeline)
 assert.deepEqual(updated.clock,session.clock)
 const b=blocksOf(workout)[0]
 const s=timeline[0],rotation=timeline.find(step=>step.phase==='rotate')
 const station=stationFor(s,b,0,true)
 assert.equal(plateText(plateBreakdown(updated.plateConfig,station.exercise,targetLoad(updated,players[0],station).weight)),'Per side: 45 + 25 lb')
 const next=stationFor(rotation,b,0,true)
 assert.equal(next.exercise.name,'Plate Raise')
 assert.equal(plateBreakdown(updated.plateConfig,next.exercise,targetLoad(updated,players[0],next).weight),null)
})
