import type { MeasurementType } from './exercise-measurement'
import type { WorkoutBlock } from './workout-blocks'

export type WorkoutSet = {
  id: string
  setNumber: number
  targetReps: string
  percent: string
  useMax: boolean
  maxLift: string
}

export type WorkoutExercise = {
  id: string
  block: WorkoutBlock
  name: string
  videoUrl: string
  description: string
  mode: MeasurementType
  sets: WorkoutSet[]
}

export type WorkoutDraft = {
  date: string
  team: string
  title: string
  exercises: WorkoutExercise[]
  editingWorkoutId: string | null
}

export type WorkoutIssue = { field: string; message: string; exerciseId?: string; blockId?: string }
type ScheduledWorkout = { id: string; workout_date: string; team_level: string }

export function validateWorkoutDraft(
  draft: WorkoutDraft,
  savedWorkouts: readonly ScheduledWorkout[],
  isSafeVideo: (url: string) => unknown,
  includeMetadata = true,
): WorkoutIssue[] {
  const issues: WorkoutIssue[] = []
  const { date, title, team, exercises, editingWorkoutId } = draft
  if (includeMetadata) {
    if (!title.trim()) issues.push({ field: 'wb-title', message: 'Enter a workout title.' })
    if (!date) issues.push({ field: 'wb-date', message: 'Choose a workout date.' })
    else if (savedWorkouts.some(w => w.id !== editingWorkoutId && w.workout_date === date && w.team_level === team)) {
      issues.push({ field: 'wb-date', message: 'A workout already exists for this team and date. Choose a different date or team.' })
    }
  }
  if (!exercises.length) issues.push({ field: 'wb-add-block', message: 'Add at least one block with an exercise.' })
  const groups = new Map<string, { block: WorkoutBlock; count: number }>()
  const names = new Map<string, number>()
  for (const ex of exercises) {
    const group = groups.get(ex.block.id)
    if (group) group.count++
    else groups.set(ex.block.id, { block: ex.block, count: 1 })
    const name = ex.name.trim().toLowerCase()
    if (name) names.set(name, (names.get(name) || 0) + 1)
  }
  let blockIndex = 0
  for (const { block, count } of groups.values()) {
    blockIndex++
    const label = block.name.trim() || 'Block ' + blockIndex
    if (!block.name.trim()) issues.push({ field: 'wb-block-name-' + block.id, blockId: block.id, message: label + ': enter a block name.' })
    if (block.superset && count < 2) issues.push({ field: 'wb-block-format-' + block.id, blockId: block.id, message: label + ': a superset needs at least two exercises. Add an exercise or choose Standard.' })
  }
  exercises.forEach((ex, index) => {
    const label = (ex.block.name.trim() || 'Unnamed block') + ' / ' + (ex.name.trim() || 'Exercise ' + (index + 1))
    function add(field: string, message: string) {
      issues.push({ field, message: label + ': ' + message, exerciseId: ex.id, blockId: ex.block.id })
    }
    const name = ex.name.trim().toLowerCase()
    if (!name) add('wb-ex-name-' + ex.id, 'select an exercise.')
    else if ((names.get(name) || 0) > 1) add('wb-ex-name-' + ex.id, 'exercise appears more than once. Combine its sets into one card or select a different exercise.')
    if (!ex.sets.length) add('wb-ex-sets-' + ex.id, 'add at least one set.')
    else if (ex.mode === 'duration' && ex.sets.length !== 1) add('wb-ex-sets-' + ex.id, 'Duration only must have exactly one set. Remove extra sets or select Timed sets.')
    for (const set of ex.sets) {
      const prefix = 'Set ' + set.setNumber + ': '
      const target = Number(set.targetReps)
      const unit = ex.mode === 'distance' ? 'distance in yards' : ex.mode === 'timed' || ex.mode === 'duration' ? 'seconds' : 'reps'
      if (!set.targetReps.trim() || !Number.isFinite(target) || target <= 0) {
        add('wb-target-' + set.id, prefix + 'enter positive ' + unit + '.')
      } else if (ex.mode !== 'distance' && (!Number.isInteger(target) || target > 2147483647)) {
        add('wb-target-' + set.id, prefix + 'enter a positive whole number of ' + unit + ' (up to 2,147,483,647).')
      }
      if (ex.mode === 'weighted' && set.useMax) {
        if (!set.percent.trim() || !Number.isFinite(Number(set.percent)) || Number(set.percent) <= 0) add('wb-percent-' + set.id, prefix + 'enter a positive percentage of max.')
        if (!set.maxLift.trim()) add('wb-max-' + set.id, prefix + 'choose the max lift.')
      }
    }
    if (ex.videoUrl.trim() && !isSafeVideo(ex.videoUrl)) add('wb-video-' + ex.id, 'enter a valid HTTPS video URL or clear the video field.')
  })
  return issues
}

// Local draft storage deliberately supports incomplete, not-yet-valid workouts.
export function readWorkoutDraft(raw: string): WorkoutDraft | null {
  try {
    const value = JSON.parse(raw)
    const str = (v: unknown): v is string => typeof v === 'string'
    const modes = ['weighted', 'reps', 'timed', 'duration', 'distance']
    if (!value || value.version !== 1 || !value.draft) return null
    const d = value.draft
    if (!str(d.date) || !str(d.team) || !str(d.title) || !(d.editingWorkoutId === null || str(d.editingWorkoutId)) || !Array.isArray(d.exercises) || !d.exercises.length) return null
    if (!d.exercises.every((ex: WorkoutExercise) => ex && str(ex.id) && ex.block && str(ex.block.id) && str(ex.block.name) && typeof ex.block.superset === 'boolean' && str(ex.name) && str(ex.videoUrl) && str(ex.description) && modes.includes(ex.mode) && Array.isArray(ex.sets) && ex.sets.every(set => set && str(set.id) && Number.isInteger(set.setNumber) && str(set.targetReps) && str(set.percent) && typeof set.useMax === 'boolean' && str(set.maxLift)))) return null
    return d as WorkoutDraft
  } catch { return null }
}
