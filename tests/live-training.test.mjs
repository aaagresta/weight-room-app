import test from 'node:test'
import assert from 'node:assert/strict'
import {buildTimeline,blocksOf,initialClock,project,stationFor,targetLoad,DEFAULT_TIMING} from '../src/lib/live-training.ts'
const p=i=>({id:String(i),first_name:'Player',last_name:String(i),team_level:'Varsity'})
const set=(n,percent=70)=>({setNumber:n,targetReps:5,useMax:true,percent,maxLift:'Bench Press'})
const mk=(name,block,n)=>({name,mode:'weighted',block,sets:Array.from({length:n},(_,i)=>set(i+1))})
const sup={id:'a',name:'Circuit',superset:true},standard={id:'b',name:'Main',superset:false}
const workout={id:'w',workout_date:'2026-12-18',team_level:'Varsity',title:'Daily',workout_data:{exercises:[mk('Bench Press',sup,3),mk('Glute Bridge',sup,2),mk('Plate Raise',sup,1),mk('Squat',standard,2)]}}
const fixture={version:1,workout,groups:[{id:'1',name:'Group 1',players:[p(1),p(2),p(3),p(4)]},{id:'2',name:'Group 2',players:[p(5),p(6),p(7)]}],defaults:DEFAULT_TIMING,blockTiming:{},autoBlocks:false,maxes:{'1':{'bench press':265}},loads:{}}
test('each athlete visits each prescribed superset station exactly once per round, uneven groups included',()=>{
 const timeline=buildTimeline(fixture),block=blocksOf(workout)[0]
 for(const group of fixture.groups) for(let player=0;player<group.players.length;player++)for(let round=0;round<3;round++){
   const names=timeline.filter(s=>s.phase==='work'&&s.block===0&&s.round===round).map(s=>stationFor(s,block,player)?.exercise.name).filter(Boolean).sort()
   assert.deepEqual(names,[['Bench Press','Glute Bridge','Plate Raise'],['Bench Press','Glute Bridge'],['Bench Press']][round].sort())
 }
})
test('standard block rotates player 1 through player 4; smaller group has a vacant turn',()=>{
 const steps=buildTimeline(fixture).filter(s=>s.phase==='work'&&s.block===1&&s.round===0)
 for(let turn=0;turn<4;turn++)assert.deepEqual([0,1,2,3].map(i=>!!stationFor(steps[turn],blocksOf(workout)[1],i)),[0,1,2,3].map(i=>i===turn))
})
test('clock advances without a browser writer and manual progression holds',()=>{
 const t=buildTimeline(fixture),hold=t.findIndex(s=>s.phase==='hold'),clock={...initialClock(t),startedAt:1000}
 assert.equal(project(t,clock,31000).step.phase,'rotate')
 const after=1000+t.slice(0,hold).reduce((a,s)=>a+s.durationMs,0)+100000
 assert.equal(project(t,clock,after).step.phase,'hold')
 assert.equal(project(t,clock,after).running,false)
})
test('automatic progression crosses blocks and stops at completion',()=>{
 const t=buildTimeline({...fixture,autoBlocks:true}),c={...initialClock(t),startedAt:0}
 assert.equal(project(t,c,t.reduce((a,s)=>a+s.durationMs,0)+1).step.phase,'done')
 assert.ok(t.some(s=>s.phase==='block'))
})
test('weighted recommendations use recorded max only and coach overrides',()=>{
 const t=buildTimeline(fixture),station=t[0].stations[0],session={...fixture,clock:initialClock(t)}
 assert.equal(targetLoad(session,p(1),station).weight,185)
 assert.equal(targetLoad(session,p(2),station).text,'Max missing')
 assert.equal(targetLoad({...session,loads:{'1|0|1':150}},p(1),station).weight,150)
})
test('timed exercise lengthens short work intervals, no extra sets generated',()=>{
 const w={...workout,workout_data:{exercises:[{name:'Plank',mode:'timed',sets:[{setNumber:1,targetReps:45,useMax:false,percent:null,maxLift:null}]}]}}
 const t=buildTimeline({...fixture,workout:w})
 assert.equal(t[0].durationMs,45000);assert.equal(t.filter(s=>s.phase==='work').length,4)
})
