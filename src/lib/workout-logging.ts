import { measurementType, type MeasurementType } from './exercise-measurement'

export type WorkoutMeasurements = {
  measurement_type?: MeasurementType
  weight: number | null
  reps_completed: number | null
  seconds_completed?: number | null
  distance_completed?: number | null
}

function valid(value: number | null | undefined) {
  return value != null && Number.isFinite(value) && value >= 0
}

export function isLoggedSet(log: WorkoutMeasurements, expected = measurementType(log.measurement_type)) {
  if (measurementType(log.measurement_type) !== expected) return false
  switch (expected) {
    case 'weighted': return valid(log.weight) && valid(log.reps_completed)
    case 'reps': return valid(log.reps_completed)
    case 'timed':
    case 'duration': return valid(log.seconds_completed)
    case 'distance': return valid(log.distance_completed)
  }
}

export function measurementUnit(mode: MeasurementType) {
  switch (mode) {
    case 'timed':
    case 'duration': return 'seconds'
    case 'distance': return 'yards'
    default: return 'reps'
  }
}

export function formatLoggedSet(log: WorkoutMeasurements) {
  switch (measurementType(log.measurement_type)) {
    case 'weighted': return `${log.weight ?? '—'} lbs × ${log.reps_completed ?? '—'}`
    case 'reps': return `${log.reps_completed ?? '—'} reps`
    case 'timed':
    case 'duration': return `${log.seconds_completed ?? '—'} seconds`
    case 'distance': return `${log.distance_completed ?? '—'} yards`
  }
}

export function measurementTotals(logs: WorkoutMeasurements[]) {
  return logs.reduce((totals, log) => {
    totals.reps += log.reps_completed ?? 0
    totals.seconds += log.seconds_completed ?? 0
    totals.yards += log.distance_completed ?? 0
    return totals
  }, { reps: 0, seconds: 0, yards: 0 })
}

export function formatSetTarget(set: { targetReps: number; useMax?: boolean; percent?: number | null }, mode: MeasurementType) {
  const target = `${set.targetReps} ${measurementUnit(mode)}`
  return mode === 'weighted' && set.useMax && set.percent != null ? `${target} @ ${set.percent}%` : target
}
