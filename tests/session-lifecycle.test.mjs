import test from 'node:test'
import assert from 'node:assert/strict'
import {activeTrainingSession,trainingRoomLifecycleKey,completeTrainingSession,freshTrainingGroups,retainSelectedGroups,groupAssignmentsMatch,roomRosterTeam,buildTimeline,initialClock,project,DEFAULT_TIMING,upgradeAnnouncementSession} from '../src/lib/live-training.ts'

const player=(id,team='Varsity')=>({id,first_name:'Test',last_name:id,team_level:team})
const groups=[{id:'g1',name:'Group 1',players:[player('a'),player('b')]},{id:'g2',name:'Group 2',players:[player('c')]}]
const workout={id:'daily-1',workout_date:'2026-12-23',team_level:'Varsity',title:'Strength',workout_data:{exercises:[{name:'Bench Press',mode:'weighted',sets:[{setNumber:1,targetReps:5,useMax:true,percent:70,maxLift:'Bench Press'}]}]}}
const base={version:1,sessionId:'room-1',workout,groups,defaults:DEFAULT_TIMING,blockTiming:{},autoBlocks:false,announcementSeconds:3,maxes:{a:{'bench press':200}},loads:{}}
const timeline=buildTimeline(base)
const session={...base,clock:{...initialClock(timeline),startedAt:1000}}

test('closing a running room stops the clock and hides it from BOTH projections while preserving its snapshot',()=>{
 const completed=completeTrainingSession(session,5500)
 assert.equal(completed.completedAt,new Date(5500).toISOString())
 assert.equal(completed.clock.startedAt,null)
 assert.equal(completed.clock.remainingMs,project(timeline,session.clock,5500).remainingMs)
 assert.equal(activeTrainingSession(completed),undefined)
 assert.deepEqual(completed.groups,session.groups)
 assert.deepEqual(completed.workout,session.workout)
 assert.equal(session.clock.startedAt,1000)
 assert.equal(completeTrainingSession(completed,99999),completed)
 assert.equal(upgradeAnnouncementSession(completed),completed)
})

test('old rooms without lifecycle fields remain available until explicitly completed',()=>{
 const legacy={...session,sessionId:undefined}
 assert.equal(activeTrainingSession(legacy),legacy)
 assert.match(trainingRoomLifecycleKey(legacy),/^active:legacy:/)
 assert.equal(activeTrainingSession(completeTrainingSession(legacy,5000)),undefined)
})

test('timer updates do not rehydrate setup, but a completed or newly prepared room changes its lifecycle key',()=>{
 const key=trainingRoomLifecycleKey(session)
 assert.equal(trainingRoomLifecycleKey({...session,clock:initialClock(timeline,2)}),key)
 const completed=completeTrainingSession(session,5500)
 assert.notEqual(trainingRoomLifecycleKey(completed),key)
 assert.notEqual(trainingRoomLifecycleKey({...session,sessionId:'new-room'}),key)
 assert.equal(trainingRoomLifecycleKey(null),'empty')
})

test('fresh setup carries only group count, not the old roster or group IDs',()=>{
 const closed=completeTrainingSession(session,5500)
 let n=0
 const draft=freshTrainingGroups(closed,()=> 'fresh-'+(++n))
 assert.equal(draft.count,2)
 assert.deepEqual(draft.participantIds,[])
 assert.deepEqual(draft.groups.map(g=>g.players),[[],[]])
 assert.deepEqual(draft.groups.map(g=>g.id),['fresh-1','fresh-2'])
 assert.equal(freshTrainingGroups(undefined,()=>String(++n)).count,4)
})

test('only explicitly selected players can be prepared; deselection removes draft assignment',()=>{
 assert.equal(groupAssignmentsMatch(groups,['a','b','c']),true)
 assert.equal(groupAssignmentsMatch(groups,['a','b']),false)
 assert.equal(groupAssignmentsMatch(groups,['a','b','c','d']),false)
 assert.equal(groupAssignmentsMatch(groups,[]),false)
 const reduced=retainSelectedGroups(groups,['a','c'])
 assert.deepEqual(reduced.map(g=>g.players.map(p=>p.id)),[['a'],['c']])
 assert.equal(groupAssignmentsMatch(reduced,['a','c']),true)
 assert.equal(groupAssignmentsMatch([...reduced,{id:'duplicate',name:'Duplicate',players:[player('a')]}],['a','c']),false)
 assert.equal(groups[0].players.length,2)
})

test('roster team remembered across new rooms and supports legacy mixed-team sessions',()=>{
 assert.equal(roomRosterTeam(undefined),'All')
 assert.equal(roomRosterTeam(session),'Varsity')
 assert.equal(roomRosterTeam({...session,rosterTeam:'All'}),'All')
 assert.equal(roomRosterTeam({...session,groups:[{id:'mixed',name:'Mixed',players:[player('a'),player('d','JV')]}]}),'All')
})
