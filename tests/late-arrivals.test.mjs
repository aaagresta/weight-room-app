import test from 'node:test'
import assert from 'node:assert/strict'
import {buildTimeline,blocksOf,initialClock,project,stationFor,targetLoad,DEFAULT_TIMING,planLateArrival,addLateAthlete,athleteJoinedForStep} from '../src/lib/live-training.ts'
const athlete=id=>({id,first_name:'Player',last_name:id,team_level:'Varsity'})
const set=n=>({setNumber:n,targetReps:5,useMax:true,percent:70,maxLift:'Bench Press'})
const make=(superset=true,rounds=3)=>{
 const block={id:'b',name:'Block 1',superset}
 const session={version:1,sessionId:'room',workout:{id:'w',title:'Workout',team_level:'Varsity',workout_date:'2026-12-23',workout_data:{exercises:(superset?['Bench Press','Glute Bridge','Plate Raises']:['Bench Press']).map(name=>({name,block,sets:Array.from({length:rounds},(_,i)=>set(i+1))}))}},groups:[{id:'a',name:'Group 1',players:['1','2','3','4'].map(athlete)},{id:'b',name:'Group 2',players:['5','6','7'].map(athlete)}],defaults:DEFAULT_TIMING,blockTiming:{},autoBlocks:true,announcementSeconds:3,maxes:{'1':{'bench press':200}},loads:{'1|0|1':135}}
 return {...session,clock:initialClock(buildTimeline(session))}
}
const pauseAt=(session,find,remaining=7000)=>{
 const steps=buildTimeline(session),index=steps.findIndex(find)
 assert.ok(index>=0)
 return project(steps,{...initialClock(steps,index),remainingMs:remaining},0)
}
const viewOf=session=>project(buildTimeline(session),session.clock,0)
test('a late athlete fills a vacant superset slot without changing the timeline, weights or paused clock',()=>{
 const session=make(),state=pauseAt(session,s=>s.round===0&&s.rotation===1&&s.phase==='rotate')
 const next=addLateAthlete(session,state,'b',athlete('8'),{'8':{'bench press':250}})
 assert.deepEqual(buildTimeline(next),buildTimeline(session))
 assert.deepEqual(viewOf(next),state)
 assert.equal(next.clock.startedAt,null)
 assert.equal(next.sessionId,session.sessionId)
 assert.deepEqual(next.groups[1].players.map(p=>p.id),['5','6','7','8'])
 assert.equal(session.groups[1].players.length,3)
 assert.deepEqual(next.loads,session.loads)
 assert.equal(targetLoad(next,athlete('8'),state.step.stations[0]).weight,175)
 assert.equal(athleteJoinedForStep(next,'8',state.step),true)
})
test('an extra superset position waits until the next round; prior assignments and clock are preserved',()=>{
 const session=make(),state=pauseAt(session,s=>s.round===0&&s.rotation===1&&s.phase==='work')
 const next=addLateAthlete(session,state,'a',athlete('8'),{})
 assert.deepEqual(next.lateArrivals['8'],{block:0,exercise:0,round:1})
 assert.deepEqual(viewOf(next),state)
 const oldSteps=buildTimeline(session),steps=buildTimeline(next)
 assert.deepEqual(steps.filter(s=>s.round===0),oldSteps.filter(s=>s.round===0))
 assert.equal(athleteJoinedForStep(next,'8',state.step),false)
 const joined=steps.filter(s=>s.phase==='work'&&s.round===1)
 assert.equal(joined.length,5)
 assert.equal(athleteJoinedForStep(next,'8',joined[0]),true)
 for(let i=0;i<5;i++)assert.deepEqual(joined.map(s=>stationFor(s,blocksOf(session.workout)[0],i)?.exercise.name).filter(Boolean).sort(),['Bench Press','Glute Bridge','Plate Raises'].sort())
})
test('before the first rotation starts a superset can grow immediately with the clock unchanged',()=>{
 const session=make(),state=viewOf(session)
 const next=addLateAthlete(session,state,'a',athlete('8'),{})
 assert.equal(viewOf(next).step.rotations,5)
 assert.equal(viewOf(next).remainingMs,state.remainingMs)
 assert.equal(viewOf(next).index,state.index)
 assert.equal(athleteJoinedForStep(next,'8',viewOf(next).step),true)
})
test('a standard block can safely append a turn even mid-round and on the final set',()=>{
 const session=make(false,1),state=pauseAt(session,s=>s.rotation===2&&s.phase==='work')
 const next=addLateAthlete(session,state,'a',athlete('8'),{})
 const view=viewOf(next)
 assert.equal(view.index,state.index)
 assert.equal(view.remainingMs,state.remainingMs)
 assert.equal(view.step.rotation,state.step.rotation)
 const work=buildTimeline(next).filter(s=>s.phase==='work')
 assert.equal(work.length,5)
 for(let i=0;i<5;i++)assert.deepEqual(work.map(s=>!!stationFor(s,blocksOf(session.workout)[0],i)),Array.from({length:5},(_,j)=>i===j))
})
test('a second added athlete cannot jump ahead of a pending athlete after coach rewinds',()=>{
 const session=make(),state=pauseAt(session,s=>s.round===1&&s.rotation===1&&s.phase==='work')
 const first=addLateAthlete(session,state,'a',athlete('8'),{})
 const earlier=pauseAt(first,s=>s.round===0&&s.rotation===0&&s.phase==='work',30000)
 const second=addLateAthlete(first,earlier,'a',athlete('9'),{})
 assert.deepEqual(second.lateArrivals['8'],{block:0,exercise:0,round:2})
 assert.deepEqual(second.lateArrivals['9'],second.lateArrivals['8'])
 assert.deepEqual(viewOf(second),earlier)
})
test('a late arrival during rest joins next full round',()=>{
 const session=make(),state=pauseAt(session,s=>s.round===0&&s.phase==='rest')
 const next=addLateAthlete(session,state,'b',athlete('8'),{})
 assert.deepEqual(next.lateArrivals['8'],{block:0,exercise:0,round:1})
 assert.deepEqual(viewOf(next),state)
})
test('no safe insertion into a full superset in its final round, but a vacant slot is allowed',()=>{
 const session=make(true,1),state=pauseAt(session,s=>s.rotation===1&&s.phase==='work')
 assert.equal(planLateArrival(session,state,'a'),null)
 assert.equal(planLateArrival(session,state,'b').immediate,true)
 assert.throws(()=>addLateAthlete(session,state,'a',athlete('8'),{}),/No safe rotation/)
})
test('reject duplicates, completed room and running clock',()=>{
 const session=make(),state=viewOf(session)
 assert.throws(()=>addLateAthlete(session,state,'b',athlete('1'),{}),/already/)
 assert.throws(()=>addLateAthlete(session,{...state,running:true},'a',athlete('8'),{}),/Pause/)
 assert.throws(()=>addLateAthlete({...session,completedAt:'2026-12-23'},state,'a',athlete('8'),{}),/Pause/)
})
