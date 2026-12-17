// The flat exercises array remains the source of truth for prescriptions and logs.
// Optional block metadata is stored alongside each exercise, preserving legacy workouts.
export type WorkoutBlock = { id: string; name: string; superset: boolean }
type BlockExercise = { block?: WorkoutBlock | null }

export function groupWorkoutExercises<T extends BlockExercise>(exercises: readonly T[]) {
  const groups: { block: WorkoutBlock | null; exercises: T[] }[] = []
  for (const exercise of exercises) {
    const block = exercise.block?.id ? exercise.block : null
    const previous = groups[groups.length - 1]
    if (previous && previous.block?.id === block?.id) previous.exercises.push(exercise)
    else groups.push({ block, exercises: [exercise] })
  }
  return groups
}

// Normal blocks are exercise-by-exercise; supersets are round-by-round.
// Exercises with fewer sets simply drop out of later rounds.
export function orderWorkoutSets<S, E extends BlockExercise & { sets: S[] }>(
  exercises: readonly E[],
): { exercise: E; set: S; block: WorkoutBlock | null; round: number | null }[] {
  const result: { exercise: E; set: S; block: WorkoutBlock | null; round: number | null }[] = []
  for (const { block, exercises: group } of groupWorkoutExercises(exercises)) {
    if (block?.superset && group.length > 1) {
      const rounds = Math.max(...group.map(exercise => exercise.sets.length))
      for (let i = 0; i < rounds; i++) {
        for (const exercise of group) {
          if (i < exercise.sets.length) result.push({ exercise, set: exercise.sets[i], block, round: i + 1 })
        }
      }
    } else {
      for (const exercise of group) {
        for (const set of exercise.sets) result.push({ exercise, set, block, round: null })
      }
    }
  }
  return result
}

export function workoutBlockLabel(block: WorkoutBlock) {
  return block.name + (block.superset ? ' · Superset' : '')
}
