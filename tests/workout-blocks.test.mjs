import test from 'node:test'
import assert from 'node:assert/strict'
import { orderWorkoutSets, groupWorkoutExercises } from '../src/lib/workout-blocks.ts'

const standard = { id: 'a', name: 'Strength', superset: false }
const superset = { id: 'b', name: 'Accessory', superset: true }
const exercise = (name, count, block) => ({name, block, sets: Array.from({length:count}, (_,i)=>({setNumber:i+1}))})
const keys = entries => entries.map(({exercise,set,round})=>[exercise.name,set.setNumber,round])

test('legacy workouts retain original exercise-by-exercise order', () => {
  assert.deepEqual(keys(orderWorkoutSets([exercise('Bench',2),exercise('Row',2)])), [
    ['Bench',1,null],['Bench',2,null],['Row',1,null],['Row',2,null]
  ])
})

test('standard block completes every set of an exercise before the next exercise', () => {
  assert.deepEqual(keys(orderWorkoutSets([exercise('Bench',2,standard),exercise('Row',2,standard)])), [
    ['Bench',1,null],['Bench',2,null],['Row',1,null],['Row',2,null]
  ])
})

test('superset alternates exercises by round, handles unequal set counts, and preserves identity', () => {
  const exercises = [exercise('Bench',3,superset),exercise('Row',2,superset),exercise('Plank',1,superset)]
  const entries = orderWorkoutSets(exercises)
  assert.deepEqual(keys(entries), [['Bench',1,1],['Row',1,1],['Plank',1,1],['Bench',2,2],['Row',2,2],['Bench',3,3]])
  assert.equal(entries[1].set,exercises[1].sets[0])
})

test('mixed blocks retain block order after JSON serialization and keep every set', () => {
  const final = {...standard,id:'c',name:'Finisher'}
  const exercises = JSON.parse(JSON.stringify([exercise('Squat',2,standard),exercise('Bench',2,superset),exercise('Row',2,superset),exercise('Sprint',1,final)]))
  assert.deepEqual(groupWorkoutExercises(exercises).map(group=>group.block.name),['Strength','Accessory','Finisher'])
  assert.deepEqual(keys(orderWorkoutSets(exercises)),[['Squat',1,null],['Squat',2,null],['Bench',1,1],['Row',1,1],['Bench',2,2],['Row',2,2],['Sprint',1,null]])
})
