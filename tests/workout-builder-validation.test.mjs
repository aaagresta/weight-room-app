import test from 'node:test'
import assert from 'node:assert/strict'
import { validateWorkoutDraft, readWorkoutDraft } from '../src/lib/workout-builder-validation.ts'
import { safeExerciseVideoUrl } from '../src/lib/exercise-video.ts'
const set = (id, overrides = {}) => ({id, setNumber: 1, targetReps: '5', percent:'75', useMax:true, maxLift:'Bench Press', ...overrides})
const block = {id:'b1',name:'Strength',superset:false}
const exercise = (id, name, overrides = {}) => ({id,name,block,mode:'weighted',videoUrl:'',description:'',sets:[set(id+'s')],...overrides})
const draft = (exercises, overrides = {}) => ({date:'2026-12-23',team:'Varsity',title:'Upper body',editingWorkoutId:null,exercises,...overrides})
const validate = (d, saved = [], metadata = true) => validateWorkoutDraft(d, saved, safeExerciseVideoUrl, metadata)

test('valid standard and uneven superset prescriptions save', () => {
 const circuit = {id:'b2',name:'Circuit',superset:true}
 const d = draft([exercise('e1','Bench'),exercise('e2','Row',{block:circuit,sets:[set('s2'),set('s3',{setNumber:2})]}),exercise('e3','Plank',{block:circuit,mode:'duration',sets:[set('s4',{targetReps:'30'})]})])
 assert.deepEqual(validate(d), [])
})
test('reports all fields in all blocks, including collapsed cards, independently', () => {
 const d = draft([exercise('e1','Bench',{sets:[set('s1',{targetReps:'',maxLift:'',percent:'0'})]}),exercise('e2','',{block:{id:'b2',name:'',superset:true},videoUrl:'bad',sets:[set('s2',{targetReps:'2.5',useMax:false})]})],{title:'',date:''})
 const errors = validate(d)
 assert.deepEqual(new Set(errors.map(e=>e.field)), new Set(['wb-title','wb-date','wb-block-name-b2','wb-block-format-b2','wb-target-s1','wb-percent-s1','wb-max-s1','wb-ex-name-e2','wb-target-s2','wb-video-e2']))
 assert.match(errors.find(e=>e.field==='wb-percent-s1').message,/Strength \/ Bench: Set 1/)
 assert.equal(errors.find(e=>e.field==='wb-video-e2').exerciseId,'e2')
})
test('distance decimals are allowed; duration one set; no-max sets ignore loading', () => {
 const d = draft([exercise('e1','Sprint',{mode:'distance',sets:[set('s1',{targetReps:'12.5',maxLift:'',percent:''})]}),exercise('e2','Bench',{sets:[set('s2',{useMax:false,percent:'bad',maxLift:''})]})])
 assert.deepEqual(validate(d),[])
 assert.deepEqual(validate(draft([exercise('e3','Plank',{mode:'duration',sets:[set('s3'),set('s4')]})])).map(e=>e.field),['wb-ex-sets-e3'])
})
test('duplicate names, duplicate schedule and edited record are distinguished', () => {
 const d = draft([exercise('e1','Bench'),exercise('e2',' bench ')])
 const scheduled = [{id:'original',workout_date:d.date,team_level:d.team}]
 assert.deepEqual(validate(d,scheduled).map(e=>e.field),['wb-date','wb-ex-name-e1','wb-ex-name-e2'])
 assert.deepEqual(validate({...d,editingWorkoutId:'original'},scheduled).map(e=>e.field),['wb-ex-name-e1','wb-ex-name-e2'])
 assert.deepEqual(validate({...d,title:'',date:''},[],false).map(e=>e.field),['wb-ex-name-e1','wb-ex-name-e2'])
})
test('draft recovery preserves incomplete sets, invalid URLs, blocks and edit ID', () => {
 const d = draft([exercise('e1','',{videoUrl:'broken',sets:[set('s1',{targetReps:'',percent:'',maxLift:''})]})],{title:'',editingWorkoutId:'existing'})
 assert.deepEqual(readWorkoutDraft(JSON.stringify({version:1,draft:d})),d)
 assert.equal(readWorkoutDraft('not-json'),null)
 assert.equal(readWorkoutDraft(JSON.stringify({version:1,draft:{...d,exercises:[{name:'incomplete'}]}})),null)
})
