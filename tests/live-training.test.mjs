import test from 'node:test'
import assert from 'node:assert/strict'
import {buildTimeline,blocksOf,initialClock,project,stationFor,targetLoad,DEFAULT_TIMING,clockAt,remapPhase,cueSnapshot,phaseCue,upgradeAnnouncementSession,DEFAULT_ANNOUNCEMENT_SECONDS,populatedGroups,sameTrainingGroups,resizeTrainingGroups} from '../src/lib/live-training.ts'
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

test('announcements insert clock-driven delays without changing any existing working sets',()=>{
 const old=buildTimeline(fixture),withCues=buildTimeline({...fixture,announcementSeconds:3})
 assert.deepEqual(withCues.filter(s=>s.phase!=='announce'),old)
 assert.equal(withCues.length,old.length+old.slice(0,-1).filter(s=>s.durationMs>0).length)
 for(let i=1;i<withCues.length;i++){
  if(withCues[i].phase!=='announce')continue
  assert.equal(withCues[i].phase,'announce')
  assert.equal(withCues[i].announces,withCues[i+1].phase)
  assert.equal(withCues[i].durationMs,3000)
  assert.deepEqual(withCues[i].stations,withCues[i+1].stations)
 }
 const clock={...initialClock(withCues),startedAt:1000}
 assert.equal(project(withCues,clock,30999).step.phase,'work')
 assert.equal(project(withCues,clock,31000).step.phase,'announce')
 assert.equal(project(withCues,clock,31000).step.announces,'rotate')
 assert.equal(project(withCues,clock,33999).remainingMs,1)
 assert.equal(project(withCues,clock,34000).step.phase,'rotate')
 assert.equal(project(withCues,clock,34000).remainingMs,15000)
 assert.deepEqual(buildTimeline({...fixture,announcementSeconds:0}),old)
})
test('announce phases support pause and preserve manual block holds and completion',()=>{
 const t=buildTimeline({...fixture,announcementSeconds:3}), clock={...initialClock(t),startedAt:1000}
 const a=project(t,clock,32000),pause=clockAt(a,32000,false)
 assert.equal(a.step.phase,'announce')
 assert.equal(project(t,pause,60000).remainingMs,2000)
 assert.equal(project(t,{...pause,startedAt:60000},62000).step.phase,'rotate')
 const hold=t.findIndex(s=>s.phase==='hold')
 assert.equal(t[hold-1].announces,'hold')
 const later=1000+t.slice(0,hold).reduce((a,s)=>a+s.durationMs,0)+10000
 assert.equal(project(t,clock,later).step.phase,'hold')
 const auto=buildTimeline({...fixture,autoBlocks:true,announcementSeconds:3})
 assert.ok(auto.some(s=>s.phase==='announce'&&s.announces==='block'))
 assert.ok(auto.some(s=>s.phase==='announce'&&s.announces==='done'))
 assert.equal(project(auto,{...initialClock(auto),startedAt:0},auto.reduce((n,s)=>n+s.durationMs,0)+1).step.phase,'done')
})
test('paused session timing changes remap the actual phase, not the former array index',()=>{
 const old=buildTimeline(fixture),withCues=buildTimeline({...fixture,announcementSeconds:3})
 const oldPhase=old.find(s=>s.phase==='work'&&s.block===1&&s.round===1&&s.rotation===2)
 const mapped=withCues[remapPhase(oldPhase,withCues)]
 assert.deepEqual(mapped,oldPhase)
 const announce=withCues.find(s=>s.phase==='announce'&&s.announces==='rotate')
 assert.equal(old[remapPhase(announce,old)].phase,'rotate')
 const hold=old.find(s=>s.phase==='hold')
 const fullyAuto=buildTimeline({...fixture,autoBlocks:true,announcementSeconds:3})
 assert.equal(fullyAuto[remapPhase(hold,fullyAuto)].phase,'block')
})
test('the rotation announcement previews the same station assignments as the upcoming rotation',()=>{
 const steps=buildTimeline({...fixture,announcementSeconds:3}),a=steps.findIndex(s=>s.phase==='announce'&&s.announces==='rotate')
 assert.deepEqual([0,1,2,3].map(p=>stationFor(steps[a],blocksOf(workout)[0],p,true)),[0,1,2,3].map(p=>stationFor(steps[a+1],blocksOf(workout)[0],p,true)))
})
test('audio cues fire once per phase entry, not on ticks or stale catch-up',()=>{
 const timeline=buildTimeline({...fixture,announcementSeconds:3}),clock={...initialClock(timeline),startedAt:0}
 const cue=at=>cueSnapshot(project(timeline,clock,at))
 const paused=cueSnapshot(project(timeline,initialClock(timeline),0))
 assert.equal(phaseCue(paused,cue(0)),'work')
 assert.equal(phaseCue(cue(29900),cue(30000)),'rotate')
 assert.equal(phaseCue(cue(30000),cue(31000)),null)
 assert.equal(phaseCue(cue(32900),cue(33000)),'start')
 assert.equal(phaseCue(null,cue(33000)),null)
 assert.equal(phaseCue(cue(29900),cue(33000)),null)
 const old=buildTimeline(fixture), oldClock={...initialClock(old),startedAt:0}
 assert.equal(phaseCue(cueSnapshot(project(old,oldClock,29900)),cueSnapshot(project(old,oldClock,30000))),'rotate')
 const end=timeline.findIndex(s=>s.phase==='hold')
 const beforeHold=timeline.slice(0,end-1).reduce((n,s)=>n+s.durationMs,0)
 assert.equal(phaseCue(cue(beforeHold-100),cue(beforeHold)),'hold')
 assert.equal(phaseCue(cue(beforeHold),cue(beforeHold+3000)),null)
})


test('legacy paused session receives three-second announcements without losing phase or remaining time',()=>{
 const old=buildTimeline(fixture),index=old.findIndex(s=>s.phase==='work'&&s.block===1&&s.round===1&&s.rotation===2)
 const session={...fixture,clock:{...initialClock(old,index),remainingMs:12345}}
 const upgraded=upgradeAnnouncementSession(session),steps=buildTimeline(upgraded)
 assert.equal(upgraded.announcementSeconds,DEFAULT_ANNOUNCEMENT_SECONDS)
 assert.deepEqual(steps[upgraded.clock.index],old[index])
 assert.equal(upgraded.clock.remainingMs,12345)
 assert.equal(upgraded.clock.totalMs,session.clock.totalMs)
 assert.equal(upgraded.clock.startedAt,null)
 const resumed={...upgraded.clock,startedAt:1000}
 assert.equal(project(steps,resumed,13344).step.phase,'work')
 const next=project(steps,resumed,13345)
 assert.equal(next.step.phase,'announce')
 assert.equal(next.remainingMs,3000)
 assert.equal(next.step.announces,'rotate')
 assert.equal(upgradeAnnouncementSession(upgraded),upgraded)
})
test('explicit zero stays off and a running legacy timeline is not shifted until paused',()=>{
 const old=buildTimeline(fixture)
 const disabled={...fixture,announcementSeconds:0,clock:initialClock(old,3)}
 assert.equal(upgradeAnnouncementSession(disabled),disabled)
 const running={...fixture,clock:{...initialClock(old,3),startedAt:10000}}
 assert.equal(upgradeAnnouncementSession(running),running)
 const current=project(old,running.clock,15000)
 const paused={...running,clock:clockAt(current,15000,false)}
 const upgraded=upgradeAnnouncementSession(paused)
 assert.equal(upgraded.announcementSeconds,3)
 assert.deepEqual(buildTimeline(upgraded)[upgraded.clock.index],current.step)
 assert.equal(upgraded.clock.remainingMs,current.remainingMs)
})


test('group setup recognizes player swaps, order changes and new assignments',()=>{
 const saved=fixture.groups
 const cloned=saved.map(g=>({...g,players:[...g.players]}))
 assert.ok(sameTrainingGroups(saved,cloned))
 const switched=[{...cloned[0],players:[...cloned[0].players.slice(1),cloned[1].players[0]]},{...cloned[1],players:[...cloned[1].players.slice(1),cloned[0].players[0]]}]
 assert.equal(sameTrainingGroups(saved,switched),false)
 assert.equal(sameTrainingGroups(saved,[{...cloned[0],players:[...cloned[0].players].reverse()},cloned[1]]),false)
 assert.equal(sameTrainingGroups(saved,[]),false)
})
test('group count changes preserve retained assignments and empty groups do not affect the live room',()=>{
 let i=0;const newId=()=>String(++i+100)
 const grown=resizeTrainingGroups(fixture.groups,4,newId)
 assert.equal(grown.length,4);assert.deepEqual(grown.slice(0,2),fixture.groups)
 assert.ok(sameTrainingGroups(fixture.groups,grown))
 assert.equal(populatedGroups(grown).length,2)
 const shrunk=resizeTrainingGroups(grown,1,newId)
 assert.equal(shrunk.length,1);assert.deepEqual(shrunk[0],fixture.groups[0])
 assert.equal(sameTrainingGroups(fixture.groups,shrunk),false)
})
