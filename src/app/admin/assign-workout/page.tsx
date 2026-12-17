'use client'

import { formatSetTarget, measurementUnit } from '@/lib/workout-logging'
import './workout-builder.css'
import { groupWorkoutExercises, workoutBlockLabel, type WorkoutBlock } from '@/lib/workout-blocks'

import React, { useEffect, useState } from 'react'
import { supabase } from '../../../lib/supabase'
import { safeExerciseVideoUrl } from '@/lib/exercise-video'
import { measurementTypes, measurementType, type MeasurementType } from '@/lib/exercise-measurement'

type ExerciseOption = {
  id: string
  name: string
  category: string | null
  videoUrl: string | null
  description: string
  mode: MeasurementType
}

type WorkoutSet = {
  id: string
  setNumber: number
  targetReps: string
  percent: string
  useMax: boolean
  maxLift: string
}

type WorkoutExercise = {
  id: string
  block: WorkoutBlock
  name: string
  videoUrl: string
  description: string
  mode: MeasurementType
  sets: WorkoutSet[]
}

type SavedWorkoutSet = {
  setNumber: number
  targetReps: number
  percent: number | null
  useMax: boolean
  maxLift: string | null
}

type SavedWorkoutExercise = {
  name: string
  block?: WorkoutBlock
  videoUrl?: string | null
  description?: string
  mode?: MeasurementType
  sets: SavedWorkoutSet[]
}

type DailyWorkout = {
  id: string
  workout_date: string
  team_level: string
  title: string
  workout_data: {
    exercises: SavedWorkoutExercise[]
  }
}

const MAIN_LIFTS = [
  'Bench Press',
  'Back Squat',
  'Deadlift',
  'Hang Clean',
  'Front Squat',
  'Overhead Press',
]

function makeSet(setNumber: number): WorkoutSet {
  return {
    id: crypto.randomUUID(),
    setNumber,
    targetReps: '',
    percent: '',
    useMax: false,
    maxLift: '',
  }
}

function makeBlock(name = 'Block 1'): WorkoutBlock {
  return { id: crypto.randomUUID(), name, superset: false }
}

function makeExercise(block = makeBlock()): WorkoutExercise {
  return {
    id: crypto.randomUUID(),
    name: '',
    block,
    videoUrl: '',
    description: '',
    mode: 'weighted',
    sets: [makeSet(1)],
  }
}

function normalizeExerciseRows(rows: any[] | null | undefined): ExerciseOption[] {
  return (rows || [])
    .map((row) => ({
      id: String(row.id),
      name: row.name || row.exercise_name || row.title || 'Unnamed Exercise',
      category: row.category || row.type || null,
      videoUrl: safeExerciseVideoUrl(row.video_url),
      description: row.description ?? row.cues ?? '',
      mode: measurementType(row.measurement_type,row.default_unit),
    }))
    .filter((row) => row.name && row.name !== 'Unnamed Exercise')
}

export default function AssignWorkoutPage() {
  const today = new Date().toISOString().split('T')[0]

  const [date, setDate] = useState(today)
  const [team, setTeam] = useState('Varsity')
  const [title, setTitle] = useState('')
  const [exercises, setExercises] = useState<WorkoutExercise[]>(() => [makeExercise()])
  const [exerciseOptions, setExerciseOptions] = useState<ExerciseOption[]>([])
  const [message, setMessage] = useState('')
  const [savedWorkouts, setSavedWorkouts] = useState<DailyWorkout[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [folders, setFolders] = useState<{id:string;name:string}[]>([])
  const [folderLinks, setFolderLinks] = useState<Record<string,string>>({})
  const [activeFolder, setActiveFolder] = useState('all')
  const [folderName, setFolderName] = useState('')
  const [folderNotice, setFolderNotice] = useState('')
  const [foldersReady, setFoldersReady] = useState(false)
  const [dropFolder, setDropFolder] = useState<string|null>(null)
  const dragId = React.useRef<string|null>(null)

  const [folderBusy,setFolderBusy]=useState(false)
  const folderLock=React.useRef(false)
  const [legacyFolders,setLegacyFolders]=useState(false)
  async function loadFolders(){
    const [fr,lr]=await Promise.all([
      supabase.from('workout_folders').select('id,name').order('name'),
      supabase.from('workout_folder_links').select('workout_id,folder_id')
    ])
    if(fr.error||lr.error){setFoldersReady(false);setFolderNotice('Unable to load shared folders: '+(fr.error||lr.error)?.message);return false}
    setFolders(fr.data||[])
    setFolderLinks(Object.fromEntries((lr.data||[]).map(x=>[x.workout_id,x.folder_id])))
    setActiveFolder(prev=>prev==='all'||prev==='unfiled'||(fr.data||[]).some(x=>x.id===prev)?prev:'all')
    setFoldersReady(true)
    return true
  }
  useEffect(()=>{
    void loadFolders()
    try{setLegacyFolders(!!localStorage.getItem('eagle-strength-preview-workout-folders-v1'))}catch{}
  },[])
  async function folderAction(action:()=>Promise<void>,success:string){
    if(!foldersReady||folderLock.current)return
    folderLock.current=true;setFolderBusy(true);setFolderNotice('')
    try{await action();if(await loadFolders())setFolderNotice(success)}
    catch(e){setFolderNotice('Folder operation failed: '+((e as {message?:string})?.message||'Unknown error'));await loadFolders()}
    finally{folderLock.current=false;setFolderBusy(false)}
  }
  async function createFolder(){
    const name=folderName.trim()
    if(!name||name.length>80||folders.some(f=>f.name.trim().toLowerCase()===name.toLowerCase())){setFolderNotice('Enter a unique folder name, up to 80 characters.');return}
    await folderAction(async()=>{const {error}=await supabase.from('workout_folders').insert({name}).select('id').single();if(error)throw error;setFolderName('')},'Shared folder created. Drag a workout onto it or use Move to folder.')
  }
  async function moveWorkout(id:string,folder:string){
    if(!savedWorkouts.some(w=>w.id===id)||(folder&&!folders.some(f=>f.id===folder)))return
    await folderAction(async()=>{
      const result=folder?await supabase.from('workout_folder_links').upsert({workout_id:id,folder_id:folder},{onConflict:'workout_id'}).select('workout_id').single():await supabase.from('workout_folder_links').delete().eq('workout_id',id)
      if(result.error)throw result.error
    },'Workout folder updated. Its date and assignment are unchanged.')
  }
  async function renameFolder(id:string){
    const f=folders.find(f=>f.id===id);if(!f)return
    const name=window.prompt('Rename shared folder',f.name)?.trim()
    if(!name)return
    if(name.length>80||folders.some(x=>x.id!==id&&x.name.trim().toLowerCase()===name.toLowerCase())){setFolderNotice('Choose a unique folder name, up to 80 characters.');return}
    await folderAction(async()=>{const {error}=await supabase.from('workout_folders').update({name}).eq('id',id).select('id').single();if(error)throw error},'Shared folder renamed.')
  }
  async function removeFolder(id:string){
    if(!window.confirm('Remove this shared folder for all coaches? Workouts will return to Unfiled, not be deleted.'))return
    await folderAction(async()=>{const {error}=await supabase.from('workout_folders').delete().eq('id',id).select('id').single();if(error)throw error},'Folder removed. All workouts were kept.')
  }
  async function importLocalFolders(){
    if(!window.confirm('Import your browser-only folder names and assignments into shared storage? Existing shared workout assignments will not be overwritten.'))return
    await folderAction(async()=>{
      const raw=localStorage.getItem('eagle-strength-preview-workout-folders-v1')
      if(!raw)return
      const draft=JSON.parse(raw) as {folders?:{id:string;name:string}[];links?:Record<string,string>}
      const source=Array.isArray(draft.folders)?draft.folders:[]
      const mapped:Record<string,string>={}
      const live=await supabase.from('workout_folders').select('id,name')
      if(live.error)throw live.error
      const known=new Map((live.data||[]).map(f=>[f.name.trim().toLowerCase(),f.id]))
      for(const f of source){
        if(typeof f.id!=='string'||typeof f.name!=='string')continue
        const name=f.name.trim();if(!name||name.length>80)continue
        let id=known.get(name.toLowerCase())
        if(!id){const {data,error}=await supabase.from('workout_folders').insert({name}).select('id').single();if(error)throw error;id=data.id;known.set(name.toLowerCase(),data.id)}
        if(id)mapped[f.id]=id
      }
      const valid=new Set(savedWorkouts.map(w=>w.id))
      const rows=Object.entries(draft.links||{}).filter(([id,f])=>valid.has(id)&&!!mapped[f]).map(([workout_id,f])=>({workout_id,folder_id:mapped[f]}))
      if(rows.length){const {error}=await supabase.from('workout_folder_links').upsert(rows,{onConflict:'workout_id',ignoreDuplicates:true});if(error)throw error}
      localStorage.removeItem('eagle-strength-preview-workout-folders-v1');setLegacyFolders(false)
    },'Browser folders imported. Existing shared assignments were preserved.')
  }
  const [librarySearch, setLibrarySearch] = useState('')
  const [weekStart, setWeekStart] = useState('')
  const [saving, setSaving] = useState(false)
  const [editingWorkoutId, setEditingWorkoutId] = useState<string | null>(null)
  const [view, setView] = useState<'builder' | 'library'>('builder')
  const [calendarOpen, setCalendarOpen] = useState(false)
  const [manageFolders, setManageFolders] = useState(false)
  const [collapsedExercises, setCollapsedExercises] = useState<string[]>([])
  const messageRef = React.useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (message.startsWith('Error') || message.includes('required')) messageRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [message])

  useEffect(() => {
    loadPageData()
  }, [])

  async function loadPageData() {
    setLoading(true)
    setMessage('')

    const [workoutsResult, exercisesResult, legacyExercisesResult] = await Promise.all([
      supabase
        .from('daily_workouts')
        .select('*')
        .order('workout_date', { ascending: false }),

      supabase
        .from('exercises')
        .select('*'),

      supabase
        .from('exercise_library')
        .select('*'),
    ])

    if (workoutsResult.error) {
      console.error(workoutsResult.error)
      setMessage(`Error loading workouts: ${workoutsResult.error.message}`)
      setSavedWorkouts([])
    } else {
      setSavedWorkouts((workoutsResult.data as DailyWorkout[]) || [])
    }

    const currentExercises = exercisesResult.error ? [] : normalizeExerciseRows(exercisesResult.data as any[])
    const legacyExercises = legacyExercisesResult.error ? [] : normalizeExerciseRows(legacyExercisesResult.data as any[])

    const merged = [...legacyExercises, ...currentExercises]
    const uniqueMap = new Map<string, ExerciseOption>()

    merged.forEach((exercise) => {
      const key = exercise.name.trim().toLowerCase()
      if (!uniqueMap.has(key)) {
        uniqueMap.set(key, exercise)
      }
    })

    const mergedExercises = Array.from(uniqueMap.values()).sort((a, b) =>
      a.name.localeCompare(b.name)
    )

    if (mergedExercises.length === 0) {
      if (exercisesResult.error && legacyExercisesResult.error) {
        console.error('exercises table error:', exercisesResult.error)
        console.error('exercise_library table error:', legacyExercisesResult.error)
        setMessage('Exercise library could not be loaded from exercises or exercise_library.')
      }
      setExerciseOptions([])
    } else {
      setExerciseOptions(mergedExercises)
    }

    setLoading(false)
  }

  function resetForm() {
    setEditingWorkoutId(null)
    setDate(today)
    setTeam('Varsity')
    setTitle('')
    setExercises([makeExercise()])
    setCollapsedExercises([])
    setLibrarySearch('')
  }

  function addExercise(block: WorkoutBlock) {
    setCollapsedExercises(exercises.map(exercise => exercise.id))
    const exercise = makeExercise(block)
    setExercises(prev => {
      const last = prev.map(ex => ex.block.id).lastIndexOf(block.id)
      return [...prev.slice(0, last + 1), exercise, ...prev.slice(last + 1)]
    })
  }

  function newBlock(existing: WorkoutExercise[]) {
    const names = new Set(existing.map(ex => ex.block.name.trim().toLowerCase()))
    let number = 1
    while (names.has('block ' + number)) number++
    return makeBlock('Block ' + number)
  }

  function addBlock() {
    setCollapsedExercises(exercises.map(exercise => exercise.id))
    setExercises(prev => [...prev, makeExercise(newBlock(prev))])
  }

  function updateBlock(id: string, patch: Partial<Pick<WorkoutBlock, 'name' | 'superset'>>) {
    setExercises(prev => prev.map(ex => ex.block.id === id ? { ...ex, block: { ...ex.block, ...patch } } : ex))
  }

  function moveBlock(id: string, delta: number) {
    setExercises(prev => {
      const groups = groupWorkoutExercises(prev)
      const index = groups.findIndex(group => group.block?.id === id)
      const next = index + delta
      if (index < 0 || next < 0 || next >= groups.length) return prev
      ;[groups[index], groups[next]] = [groups[next], groups[index]]
      return groups.flatMap(group => group.exercises)
    })
  }

  function moveExerciseToBlock(exerciseId: string, blockId: string) {
    setExercises(prev => {
      const exercise = prev.find(ex => ex.id === exerciseId)
      if (!exercise || exercise.block.id === blockId) return prev
      const remaining = prev.filter(ex => ex.id !== exerciseId)
      if (blockId === 'new') return [...remaining, { ...exercise, block: newBlock(prev) }]
      const block = remaining.find(ex => ex.block.id === blockId)?.block
      if (!block) return prev
      const last = remaining.map(ex => ex.block.id).lastIndexOf(blockId)
      return [...remaining.slice(0, last + 1), { ...exercise, block }, ...remaining.slice(last + 1)]
    })
  }

  function moveExerciseWithinBlock(exerciseId: string, delta: number) {
    setExercises(prev => {
      const index = prev.findIndex(ex => ex.id === exerciseId)
      const next = index + delta
      if (index < 0 || next < 0 || next >= prev.length || prev[index].block.id !== prev[next].block.id) return prev
      const reordered = [...prev]
      ;[reordered[index], reordered[next]] = [reordered[next], reordered[index]]
      return reordered
    })
  }

  function removeExercise(exerciseId: string) {
    setExercises(prev => {
      const next = prev.filter(exercise => exercise.id !== exerciseId)
      return next.length > 0 ? next : [makeExercise()]
    })
  }

  function validateBlocks() {
    const groups = groupWorkoutExercises(exercises)
    const invalid = groups.find(group => !group.block || !group.block.name.trim() || (group.block.superset && group.exercises.length < 2))
    if (!invalid) return true
    setMessage(!invalid.block || !invalid.block.name.trim() ? 'Error: Enter a name for every block.' : 'Error: ' + invalid.block.name + ' needs at least two exercises for a superset. Add an exercise or switch to standard.')
    return false
  }

  function updateExerciseName(exerciseId: string, value: string) {
    setExercises((prev) =>
      prev.map((exercise) =>
        exercise.id === exerciseId && exercise.name !== value ? { ...exercise, name: value, videoUrl: exerciseOptions.find(option => option.name === value)?.videoUrl || '', description: exerciseOptions.find(option => option.name === value)?.description || '', mode: exerciseOptions.find(option => option.name === value)?.mode || 'weighted', sets: [makeSet(1)] } : exercise
      )
    )
  }

  function addSet(exerciseId: string) {
    setExercises((prev) =>
      prev.map((exercise) => {
        if (exercise.id !== exerciseId) return exercise
        const nextSetNumber = exercise.sets.length + 1
        return {
          ...exercise,
          sets: [...exercise.sets, { ...exercise.sets[exercise.sets.length - 1], id: crypto.randomUUID(), setNumber: nextSetNumber }],
        }
      })
    )
  }

  function removeSet(exerciseId: string, setId: string) {
    setExercises((prev) =>
      prev.map((exercise) => {
        if (exercise.id !== exerciseId) return exercise

        const filtered = exercise.sets.filter((set) => set.id !== setId)
        const rebuilt = (filtered.length > 0 ? filtered : [makeSet(1)]).map((set, index) => ({
          ...set,
          setNumber: index + 1,
        }))

        return {
          ...exercise,
          sets: rebuilt,
        }
      })
    )
  }

  function updateSetField(
    exerciseId: string,
    setId: string,
    field: 'targetReps' | 'percent' | 'useMax' | 'maxLift',
    value: string | boolean
  ) {
    setExercises((prev) =>
      prev.map((exercise) => {
        if (exercise.id !== exerciseId) return exercise

        return {
          ...exercise,
          sets: exercise.sets.map((set) =>
            set.id === setId ? { ...set, [field]: value } : set
          ),
        }
      })
    )
  }

  function startEditWorkout(workout: DailyWorkout, duplicate = false) {
    setEditingWorkoutId(duplicate ? null : workout.id)
    setDate(duplicate ? date : workout.workout_date)
    setTeam(workout.team_level)
    setTitle(workout.title)

    const legacyBlock = makeBlock()
    const rebuiltExercises: WorkoutExercise[] =
      workout.workout_data?.exercises?.map((exercise, exerciseIndex) => ({
        id: `exercise-${exerciseIndex}-${crypto.randomUUID()}`,
        name: exercise.name,
        block: exercise.block?.id ? exercise.block : legacyBlock,
        mode: measurementType(exercise.mode),
        description: exercise.description ?? exerciseOptions.find(option => option.name === exercise.name)?.description ?? '',
        videoUrl: exercise.videoUrl ?? exerciseOptions.find(option => option.name === exercise.name)?.videoUrl ?? '',
        sets:
          exercise.sets?.map((set, setIndex) => ({
            id: `set-${setIndex}-${crypto.randomUUID()}`,
            setNumber: set.setNumber,
            targetReps: String(set.targetReps ?? ''),
            percent: set.percent !== null && set.percent !== undefined ? String(set.percent) : '',
            useMax: Boolean(set.useMax),
            maxLift: set.maxLift || '',
          })) || [makeSet(1)],
      })) || [makeExercise()]

    setExercises(rebuiltExercises.length > 0 ? rebuiltExercises : [makeExercise()])
    setCollapsedExercises(rebuiltExercises.slice(1).map(exercise => exercise.id))
    setLibrarySearch('')
    setView('builder')
    setMessage(duplicate ? 'Template copied into draft. Choose a new date and save.' : 'Editing workout.')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function saveWorkout(e: React.FormEvent) {
    e.preventDefault()
    setMessage('')

    if (saving || loading) return
    if (!date) { setMessage('Error: Choose a workout date.'); return }
    if (!validateBlocks()) return
    const invalidExercise = exercises.some(exercise => !exercise.name.trim()
      || !exercise.sets.length
      || (exercise.mode === 'duration' && exercise.sets.length !== 1)
      || exercise.sets.some(set => {
        const target = Number(set.targetReps)
        return !Number.isFinite(target) || target <= 0
          || (exercise.mode !== 'distance' && (!Number.isInteger(target) || target > 2147483647))
          || (exercise.mode === 'weighted' && set.useMax
            && (!Number.isFinite(Number(set.percent)) || Number(set.percent) <= 0 || !set.maxLift.trim()))
      }))
    if (invalidExercise) {
      setCollapsedExercises([])
      setMessage('Error: Enter a positive target for every set and select a max lift and percentage for percentage sets.')
      return
    }
    if (new Set(exercises.map(ex => ex.name.trim().toLowerCase())).size !== exercises.length) { setMessage('Error: Use one exercise card per exercise to avoid duplicate set identifiers.'); return }
    if (!title.trim()) {
      setMessage('Workout title is required.')
      return
    }

    if (exercises.some(ex => ex.videoUrl.trim() && !safeExerciseVideoUrl(ex.videoUrl))) { setMessage('Error: Exercise video links must be valid HTTPS URLs.'); return }
    const cleanedExercises = exercises
      .map((exercise) => ({
        name: exercise.name.trim(),
        block: { ...exercise.block, name: exercise.block.name.trim() },
        description: exercise.description.trim(),
        mode: exercise.mode,
        videoUrl: safeExerciseVideoUrl(exercise.videoUrl),
        sets: exercise.sets
          .filter((set) => set.targetReps.trim() !== '')
          .map((set, idx) => ({
            setNumber: idx + 1,
            targetReps: Number(set.targetReps),
            percent: exercise.mode === 'weighted' && set.useMax ? Number(set.percent) : null,
            useMax: exercise.mode === 'weighted' && set.useMax,
            maxLift: exercise.mode === 'weighted' && set.useMax ? (set.maxLift || exercise.name.trim()) : null,
          })),
      }))
      .filter((exercise) => exercise.name !== '' && exercise.sets.length > 0)

    if (cleanedExercises.length === 0) {
      setMessage('Add at least one exercise with at least one set.')
      return
    }

    if (savedWorkouts.some(w=>w.id!==editingWorkoutId && w.workout_date===date && w.team_level===team)) { setMessage('Error: A workout already exists for this team and date. Edit that workout instead.'); return }
    setSaving(true)
    try {
    if (editingWorkoutId) {
      const { error } = await supabase
        .from('daily_workouts')
        .update({
          workout_date: date,
          team_level: team,
          title: title.trim(),
          workout_data: {
            exercises: cleanedExercises,
          },
        })
        .eq('id', editingWorkoutId)

      if (error) {
        console.error(error)
        setMessage(`Error updating workout: ${error.message}`)
        return
      }

      setMessage('Workout updated successfully.')
    } else {
      const { error } = await supabase.from('daily_workouts').insert([
        {
          workout_date: date,
          team_level: team,
          title: title.trim(),
          workout_data: {
            exercises: cleanedExercises,
          },
        },
      ])

      if (error) {
        console.error(error)
        setMessage(`Error saving workout: ${error.message}`)
        return
      }

      setMessage('Workout saved successfully.')
    }

    resetForm()
    await loadPageData()
    setMessage(editingWorkoutId ? 'Workout updated successfully.' : 'Workout saved successfully.')
    } finally { setSaving(false) }
  }

  async function deleteWorkout(workoutId: string) {
    const confirmed = window.confirm('Delete this workout?')
    if (!confirmed) return

    const { error } = await supabase
      .from('daily_workouts')
      .delete()
      .eq('id', workoutId)

    if (error) {
      console.error(error)
      setMessage(`Error deleting workout: ${error.message}`)
      return
    }

    if (editingWorkoutId === workoutId) {
      resetForm()
    }

    await loadPageData()
    setMessage('Workout deleted.')
  }


  const visibleWorkouts = savedWorkouts.filter(w =>
    (activeFolder === 'all' || (activeFolder === 'unfiled' ? !folderLinks[w.id] : folderLinks[w.id] === activeFolder))
    && (w.title + ' ' + w.team_level + ' ' + w.workout_date).toLowerCase().includes(search.trim().toLowerCase())
  )
  const week = Array.from({ length: 7 }, (_, i) => shiftDate(weekStart || date || today, i))
  const blocks = groupWorkoutExercises(exercises)
  const totalSets = exercises.reduce((n, ex) => n + ex.sets.length, 0)
  const allCollapsed = exercises.every(ex => collapsedExercises.includes(ex.id))
  const existingForDate = savedWorkouts.find(w => w.workout_date === date && w.team_level === team && w.id !== editingWorkoutId)
  const folderList = [{ id: 'all', name: 'All workouts' }, { id: 'unfiled', name: 'Unfiled' }, ...folders]
  const categoryGroups = Array.from(exerciseOptions.reduce((groups, option) => {
    const category = option.category?.trim() || 'Uncategorized'
    const list = groups.get(category) || []
    list.push(option)
    groups.set(category, list)
    return groups
  }, new Map<string, ExerciseOption[]>()).entries()).sort(([a], [b]) => a.localeCompare(b))

  function chooseMode(exercise: WorkoutExercise, value: string) {
    const mode = measurementType(value)
    if (mode === exercise.mode) return
    if (exercise.sets.some(s => s.targetReps.trim() || s.percent.trim()) &&
      !window.confirm('Changing the measurement type resets the sets for this exercise. Continue?')) return
    setExercises(prev => prev.map(ex => ex.id === exercise.id ? { ...ex, mode, sets: [makeSet(1)] } : ex))
  }

  function changeExerciseDetails(id: string, field: 'description' | 'videoUrl', value: string) {
    setExercises(prev => prev.map(ex => ex.id === id ? { ...ex, [field]: value } : ex))
  }

  function testDraft() {
    if (!validateBlocks()) return
    if (exercises.some(ex => !ex.name.trim() || !ex.sets.length || ex.sets.some(set => {
      const target = Number(set.targetReps)
      return !Number.isFinite(target) || target <= 0 || (ex.mode !== 'distance' && !Number.isInteger(target))
    }))) {
      setMessage('Error: Select exercises and enter a positive target for every set.')
      return
    }
    try {
      localStorage.setItem('eagle-mixed-workout-demo-v1', JSON.stringify(exercises.map(ex => ({
        name: ex.name, block: ex.block, mode: ex.mode, description: ex.description,
        videoUrl: safeExerciseVideoUrl(ex.videoUrl), sets: ex.sets.map(set => ({ target: Number(set.targetReps) }))
      }))))
      window.location.assign('/workout-demo')
    } catch { setMessage('Error saving local test draft.') }
  }

  return (
    <section className="wb">
      <header className="wb-header">
        <div>
          <div className="wb-brand">Eagle Strength</div>
          <h1>Daily Workout Builder</h1>
        </div>
        <a className="wb-btn wb-on-navy" href="/admin/exercises">Exercise library ↗</a>
      </header>

      <nav className="wb-tabs" aria-label="Workout workspace">
        <button type="button" aria-pressed={view === 'builder'} onClick={() => setView('builder')}>
          Build workout{editingWorkoutId ? ' · editing' : ''}
        </button>
        <button type="button" aria-pressed={view === 'library'} onClick={() => setView('library')}>
          Saved workouts <span className="wb-count">{savedWorkouts.length}</span>
        </button>
        <a href="/admin/calendar">Team calendar ↗</a>
      </nav>

      {message && <div ref={messageRef} role={message.startsWith('Error') || message.includes('required') ? 'alert' : 'status'}
        className={'wb-message ' + (message.startsWith('Error') || message.includes('required') ? 'wb-error' : '')}>{message}</div>}

      {view === 'builder' ? (
        <form id="daily-workout-form" onSubmit={saveWorkout} className="wb-builder">
          <section className="wb-sheet wb-meta">
            <div className="wb-section-heading">
              <h2>{editingWorkoutId ? 'Edit workout' : 'New workout'}</h2>
              <button type="button" className="wb-text" disabled={saving} onClick={() => {
                if (editingWorkoutId || title.trim() || exercises.some(ex => ex.name || ex.sets.some(s => s.targetReps))) {
                  if (!window.confirm('Clear the current draft? Saved workouts will not be changed.')) return
                }
                resetForm(); setMessage('')
              }}>{editingWorkoutId ? 'Cancel edit' : 'Clear draft'}</button>
            </div>
            <div className="wb-meta-grid">
              <label>Workout title<input value={title} onChange={e => setTitle(e.target.value)}
                placeholder="e.g. Upper Body / Speed" autoComplete="off" /></label>
              <label>Date<input type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
              <label>Team<select value={team} onChange={e => setTeam(e.target.value)}>
                <option value="Varsity">Varsity</option><option value="JV">JV</option><option value="Freshman">Freshman</option>
                {!['Varsity', 'JV', 'Freshman'].includes(team) && <option value={team}>{team}</option>}
              </select></label>
            </div>
            {existingForDate && <div className="wb-existing">
              <span><strong>{existingForDate.title}</strong> is already scheduled for this team and date.</span>
              <button type="button" className="wb-btn" onClick={() => startEditWorkout(existingForDate)}>Edit scheduled workout</button>
            </div>}
            <div className="wb-week-toggle">
              <button type="button" className="wb-text" aria-expanded={calendarOpen} onClick={() => setCalendarOpen(v => !v)}>
                {calendarOpen ? '▾ Hide training week' : '▸ Show training week'}
              </button>
              <span className="wb-muted">{date ? shortDate(date) : 'No date selected'} · {team}</span>
            </div>
            {calendarOpen && <div className="wb-week">
              <div className="wb-week-tools">
                <button type="button" className="wb-square" aria-label="Previous seven days" onClick={() => setWeekStart(shiftDate(week[0], -7))}>‹</button>
                <label className="wb-week-date">Week starting<input type="date" value={week[0]} onChange={e => setWeekStart(e.target.value)} /></label>
                <button type="button" className="wb-square" aria-label="Next seven days" onClick={() => setWeekStart(shiftDate(week[0], 7))}>›</button>
              </div>
              <div className="wb-days">
                {week.map(day => {
                  const scheduled = savedWorkouts.filter(w => w.workout_date === day && w.team_level === team)
                  return <div key={day} className={'wb-day ' + (day === date ? 'wb-day-selected' : '')}>
                    <button type="button" className="wb-day-date" aria-pressed={day === date} aria-label={(editingWorkoutId && day !== date ? 'Copy draft to ' : 'Use date ') + shortDate(day)} onClick={() => {
                      if (editingWorkoutId && day !== date) setEditingWorkoutId(null)
                      setDate(day); setMessage('Draft date selected. Save to schedule.')
                    }}><span>{weekday(day)}</span><strong>{day.slice(8)}</strong><small>{shortMonth(day)}</small></button>
                    {scheduled.map(w => <button type="button" key={w.id} className="wb-scheduled" title={w.title} onClick={() => startEditWorkout(w)}>{w.title}</button>)}
                    {!scheduled.length && <span className="wb-muted wb-day-empty">Open</span>}
                  </div>
                })}
              </div>
            </div>}
          </section>

          <section className="wb-sheet wb-exercises">
            <div className="wb-section-heading wb-exercises-heading">
              <div><h2>Workout blocks <span className="wb-count">{blocks.length}</span></h2></div>
              <div className="wb-tools">
                {exercises.length > 1 && <button className="wb-text" type="button" onClick={() => setCollapsedExercises(allCollapsed ? [] : exercises.map(ex => ex.id))}>{allCollapsed ? 'Expand all' : 'Collapse all'}</button>}
                <button type="button" className="wb-btn wb-primary" onClick={addBlock}>+ Add block</button>
              </div>
            </div>
            <div className="wb-filter">
              <label>Find exercises<input value={librarySearch} onChange={e => setLibrarySearch(e.target.value)}
                placeholder="Search by name or category" /></label>
              {librarySearch && <button type="button" className="wb-text" onClick={() => setLibrarySearch('')}>Clear</button>}
              <a href="/admin/exercises" className="wb-mobile-library-link">Library ↗</a>
            </div>
            {loading && <p className="wb-muted wb-loading" role="status">Loading exercise library…</p>}
            {!loading && !exerciseOptions.length && <p className="wb-muted wb-loading">No library exercises found. <a href="/admin/exercises">Add an exercise to the library.</a></p>}

            <div className="wb-block-list">
              {blocks.map(({block, exercises: inBlock}, blockIndex) => block && (
                <section key={block.id} className={'wb-block ' + (block.superset ? 'wb-block-superset' : '')}>
                  <div className="wb-block-header">
                    <label className="wb-block-name">Block name<input value={block.name} onChange={e => updateBlock(block.id, {name: e.target.value})} /></label>
                    <label>Format<select value={block.superset ? 'superset' : 'standard'} onChange={e => updateBlock(block.id, {superset: e.target.value === 'superset'})}>
                      <option value="standard">Standard</option><option value="superset">Superset</option>
                    </select></label>
                    <div className="wb-tools wb-block-reorder">
                      <button type="button" className="wb-square" disabled={blockIndex === 0} aria-label={'Move ' + block.name + ' up'} onClick={() => moveBlock(block.id, -1)}>↑</button>
                      <button type="button" className="wb-square" disabled={blockIndex === blocks.length - 1} aria-label={'Move ' + block.name + ' down'} onClick={() => moveBlock(block.id, 1)}>↓</button>
                    </div>
                  </div>
                  {block.superset && <p className="wb-block-help">{inBlock.length < 2 ? 'Add at least two exercises to make a superset.' : 'Players complete one set of each exercise per round.'}</p>}
                  <div className="wb-exercise-list">
              {inBlock.map((exercise, localIndex) => {
                const idx = exercises.indexOf(exercise)
                const expanded = !collapsedExercises.includes(exercise.id)
                const weighted = exercise.mode === 'weighted'
                const targetLabel = exercise.mode === 'distance' ? 'Yards' : exercise.mode === 'timed' || exercise.mode === 'duration' ? 'Seconds' : 'Reps'
                const legacyName = exercise.name && !exerciseOptions.some(option => option.name === exercise.name)
                const filter = librarySearch.trim().toLowerCase()
                return (
                  <article key={exercise.id} className={'wb-exercise ' + (expanded ? 'wb-expanded' : '')}>
                    <div className="wb-exercise-row">
                      <button type="button" className="wb-expand wb-square" aria-label={(expanded ? 'Collapse ' : 'Expand ') + (exercise.name || 'exercise ' + (idx + 1))}
                        aria-expanded={expanded} onClick={() => setCollapsedExercises(prev => expanded ? [...prev, exercise.id] : prev.filter(id => id !== exercise.id))}>
                        {expanded ? '▾' : '▸'}
                      </button>
                      <span className="wb-order">{String(idx + 1).padStart(2, '0')}</span>
                      <div className="wb-exercise-name">
                        <select aria-label={'Exercise ' + (idx + 1)} value={exercise.name} onChange={e => {
                          updateExerciseName(exercise.id, e.target.value)
                          setCollapsedExercises(prev => prev.filter(id => id !== exercise.id))
                        }}>
                          <option value="">Select exercise</option>
                          {legacyName && <option value={exercise.name}>{exercise.name} (saved exercise)</option>}
                          {categoryGroups.map(([category, options]) => {
                            const matches = options.filter(option => option.name === exercise.name || (option.name + ' ' + category).toLowerCase().includes(filter))
                            return matches.length ? <optgroup label={category} key={category}>{matches.map(option =>
                              <option key={option.id} value={option.name}>{option.name}</option>
                            )}</optgroup> : null
                          })}
                        </select>
                        {!expanded && <small className="wb-prescription">{summarizeExercise(exercise)}</small>}
                      </div>
                      <select aria-label={'Measurement type for exercise ' + (idx + 1)} className="wb-mode" value={exercise.mode} onChange={e => chooseMode(exercise, e.target.value)}>
                        {Object.entries(measurementTypes).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                      </select>
                      <button type="button" className="wb-square wb-remove" aria-label={'Remove ' + (exercise.name || 'exercise ' + (idx + 1))}
                        title="Remove exercise" onClick={() => removeExercise(exercise.id)}>×</button>
                    </div>
                    {expanded && <div className="wb-exercise-body">
                      <div className="wb-exercise-move">
                        {(blocks.length > 1 || inBlock.length > 1) && <label>Move to block<select value={block.id} onChange={e => moveExerciseToBlock(exercise.id, e.target.value)}>
                          {blocks.map((group, i) => group.block && <option key={group.block.id} value={group.block.id}>{group.block.name || 'Block ' + (i + 1)}</option>)}
                          {inBlock.length > 1 && <option value="new">+ New block</option>}
                        </select></label>}
                        {inBlock.length > 1 && <div className="wb-tools">
                          <button type="button" className="wb-btn" disabled={localIndex === 0} onClick={() => moveExerciseWithinBlock(exercise.id, -1)}>↑ Move up</button>
                          <button type="button" className="wb-btn" disabled={localIndex === inBlock.length - 1} onClick={() => moveExerciseWithinBlock(exercise.id, 1)}>↓ Move down</button>
                        </div>}
                      </div>
                      <div className={'wb-set-grid wb-set-head ' + (weighted ? 'wb-weighted' : 'wb-simple')}>
                        <span>Set</span><span>{targetLabel}</span>{weighted && <><span>Loading</span><span>% max</span><span>Max lift</span></>}<span></span>
                      </div>
                      {exercise.sets.map(set => (
                        <div key={set.id} className={'wb-set-grid wb-set ' + (weighted ? 'wb-weighted' : 'wb-simple')}>
                          <span className="wb-set-number">{set.setNumber}</span>
                          <label><span className="wb-mobile-label">{targetLabel}</span><input inputMode={exercise.mode === 'distance' ? 'decimal' : 'numeric'} aria-label={'Set ' + set.setNumber + ' ' + targetLabel.toLowerCase()}
                            value={set.targetReps} placeholder="—" onChange={e => updateSetField(exercise.id, set.id, 'targetReps', e.target.value)} /></label>
                          {weighted && <>
                            <label><span className="wb-mobile-label">Loading</span><select aria-label={'Set ' + set.setNumber + ' loading'} value={set.useMax ? 'yes' : 'no'} onChange={e => updateSetField(exercise.id, set.id, 'useMax', e.target.value === 'yes')}>
                              <option value="no">No max</option><option value="yes">% of max</option>
                            </select></label>
                            <label className={!set.useMax ? 'wb-disabled-field' : ''}><span className="wb-mobile-label">% max</span><input inputMode="decimal" aria-label={'Set ' + set.setNumber + ' percent of max'} disabled={!set.useMax}
                              value={set.percent} placeholder="—" onChange={e => updateSetField(exercise.id, set.id, 'percent', e.target.value)} /></label>
                            <label className={!set.useMax ? 'wb-disabled-field' : ''}><span className="wb-mobile-label">Max lift</span><select aria-label={'Set ' + set.setNumber + ' max lift'} value={set.maxLift}
                              disabled={!set.useMax} onChange={e => updateSetField(exercise.id, set.id, 'maxLift', e.target.value)}>
                              <option value="">Choose lift</option>
                              {MAIN_LIFTS.map(lift => <option key={lift} value={lift}>{lift}</option>)}
                              {set.maxLift && !MAIN_LIFTS.includes(set.maxLift) && <option value={set.maxLift}>{set.maxLift}</option>}
                            </select></label>
                          </>}
                          <button type="button" className="wb-square wb-remove wb-remove-set" aria-label={'Remove set ' + set.setNumber} title="Remove set"
                            onClick={() => removeSet(exercise.id, set.id)}>×</button>
                        </div>
                      ))}
                      <div className="wb-exercise-actions">
                        <button type="button" className="wb-text" disabled={exercise.mode === 'duration'} onClick={() => addSet(exercise.id)}>+ Add set</button>
                        <details className="wb-instructions">
                          <summary>Coaching instructions &amp; video{exercise.description || exercise.videoUrl ? ' · saved' : ''}</summary>
                          <div className="wb-detail-fields">
                            <label>Coaching instructions<textarea rows={2} value={exercise.description} onChange={e => changeExerciseDetails(exercise.id, 'description', e.target.value)} /></label>
                            <label>Demo video<input type="url" value={exercise.videoUrl} placeholder="https://…" onChange={e => changeExerciseDetails(exercise.id, 'videoUrl', e.target.value)} /></label>
                            {safeExerciseVideoUrl(exercise.videoUrl) && <a href={safeExerciseVideoUrl(exercise.videoUrl)!} target="_blank" rel="noopener noreferrer">Preview video ↗</a>}
                          </div>
                        </details>
                      </div>
                    </div>}
                  </article>
                )
              })}
                  </div>
                  <button type="button" className="wb-add-row" onClick={() => addExercise(block)}>+ Add exercise to {block.name || 'block'}</button>
                </section>
              ))}
            </div>
            <button type="button" className="wb-add-row" onClick={addBlock}>+ Add another block</button>
          </section>

          <div className="wb-savebar">
            <span className="wb-save-summary"><strong>{exercises.length}</strong> {exercises.length === 1 ? 'exercise' : 'exercises'} <span>·</span> <strong>{totalSets}</strong> {totalSets === 1 ? 'set' : 'sets'}</span>
            <div className="wb-tools">
              <button type="button" className="wb-text" onClick={testDraft} disabled={saving}>Test draft</button>
              <button type="submit" className="wb-btn wb-gold" disabled={saving || loading}>{saving ? 'Saving…' : editingWorkoutId ? 'Save changes' : 'Save workout'}</button>
            </div>
          </div>
        </form>
      ) : (
        <section className="wb-sheet wb-library">
          <div className="wb-section-heading">
            <div><h2>Saved workouts</h2><p className="wb-muted">Find a workout to edit, assign, or reuse.</p></div>
            <button type="button" className="wb-btn" aria-expanded={manageFolders} onClick={() => setManageFolders(v => !v)}>{manageFolders ? 'Close folders' : 'Manage folders'}</button>
          </div>
          <div className="wb-library-tools">
            <label>Search workouts<input aria-label="Search saved workouts" value={search} onChange={e => setSearch(e.target.value)} placeholder="Title, team or date" /></label>
            <label>Folder<select aria-label="Filter by folder" value={activeFolder} onChange={e => setActiveFolder(e.target.value)}>
              {folderList.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select></label>
          </div>
          {manageFolders && <section className="wb-folder-manager">
            <div className="wb-folder-form"><label>New folder<input aria-label="New folder name" value={folderName} maxLength={80} onChange={e => setFolderName(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void createFolder() } }} placeholder="Folder name" /></label>
              <button type="button" className="wb-btn wb-primary" disabled={!foldersReady || folderBusy} onClick={createFolder}>+ Create folder</button>
              <button type="button" className="wb-btn" disabled={folderBusy} onClick={() => void loadFolders()}>Refresh</button>
              {legacyFolders && <button type="button" className="wb-btn" disabled={!foldersReady || folderBusy || loading} onClick={() => void importLocalFolders()}>Import browser folders</button>}
            </div>
            {folders.length ? folders.map(f => <div className="wb-folder-row" key={f.id}>
              <strong>{f.name}</strong><span className="wb-muted">{savedWorkouts.filter(w => folderLinks[w.id] === f.id).length} workouts</span>
              <button type="button" className="wb-text" disabled={!foldersReady || folderBusy} onClick={() => renameFolder(f.id)}>Rename</button>
              <button type="button" className="wb-text wb-danger-text" disabled={!foldersReady || folderBusy} onClick={() => removeFolder(f.id)}>Remove</button>
            </div>) : <p className="wb-muted">No shared folders yet.</p>}
          </section>}
          <div className="wb-folder-strip" aria-label="Workout folders">
            {folderList.map(f => <button type="button" key={f.id} aria-pressed={activeFolder === f.id}
              className={'wb-folder-pill ' + (dropFolder === f.id ? 'wb-drop' : '')}
              onClick={() => setActiveFolder(f.id)}
              onDragOver={e => { if (f.id !== 'all' && dragId.current) { e.preventDefault(); setDropFolder(f.id) } }}
              onDragLeave={() => setDropFolder(null)}
              onDrop={e => { e.preventDefault(); if (f.id !== 'all' && dragId.current) void moveWorkout(dragId.current, f.id === 'unfiled' ? '' : f.id); dragId.current = null; setDropFolder(null) }}>
              {f.name} <span>{savedWorkouts.filter(w => f.id === 'all' || (f.id === 'unfiled' ? !folderLinks[w.id] : folderLinks[w.id] === f.id)).length}</span>
            </button>)}
          </div>
          {folderNotice && <p role="status" className="wb-folder-notice">{folderNotice}</p>}
          {loading ? <p className="wb-empty" role="status">Loading workouts…</p> : !visibleWorkouts.length ? <p className="wb-empty">{savedWorkouts.length ? 'No workouts match this view.' : 'No saved workouts yet.'}</p> :
            <div className="wb-library-list">
              {visibleWorkouts.map(workout => (
                <article className="wb-saved-row" key={workout.id} draggable
                  onDragStart={e => { dragId.current = workout.id; e.dataTransfer.setData('text/plain', workout.id); e.dataTransfer.effectAllowed = 'move' }}
                  onDragEnd={() => { dragId.current = null; setDropFolder(null) }}>
                  <div className="wb-saved-main">
                    <div className="wb-saved-info">
                      <strong>{workout.title}</strong>
                      <small>{shortDate(workout.workout_date)} · {workout.team_level} · {workout.workout_data?.exercises?.length || 0} exercises</small>
                    </div>
                    <div className="wb-saved-actions">
                      <button type="button" className="wb-btn" onClick={() => startEditWorkout(workout)}>Edit</button>
                      <button type="button" className="wb-btn" onClick={() => startEditWorkout(workout, true)}>Use template</button>
                      <a className="wb-btn wb-primary" href={'/admin/assignments?workoutId=' + encodeURIComponent(workout.id)}>Assign</a>
                    </div>
                  </div>
                  <details className="wb-saved-details">
                    <summary>Exercises &amp; options</summary>
                    <div className="wb-saved-detail-body">
                      <div className="wb-saved-prescriptions">
                        {(workout.workout_data?.exercises || []).map((exercise, idx) => <div key={idx} className="wb-preview-exercise">
                          <strong>{exercise.name}</strong>
                          {exercise.block && <small>{workoutBlockLabel(exercise.block)}</small>}
                          <span>{(exercise.sets || []).map(set => formatSetTarget(set, measurementType(exercise.mode))).join(' · ')}</span>
                          {safeExerciseVideoUrl(exercise.videoUrl) && <a href={safeExerciseVideoUrl(exercise.videoUrl)!} target="_blank" rel="noopener noreferrer">Video ↗</a>}
                        </div>)}
                      </div>
                      <div className="wb-saved-footer">
                        <label>Move to folder<select disabled={!foldersReady || folderBusy} value={folderLinks[workout.id] || ''} onChange={e => void moveWorkout(workout.id, e.target.value)}>
                          <option value="">Unfiled</option>{folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
                        </select></label>
                        <button type="button" className="wb-text wb-danger-text" onClick={() => deleteWorkout(workout.id)}>Delete workout</button>
                      </div>
                    </div>
                  </details>
                </article>
              ))}
            </div>}
        </section>
      )}
    </section>
  )
}

function shiftDate(value: string, days: number) {
  const d = new Date(value + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}
function formatDate(value: string, options: Intl.DateTimeFormatOptions) {
  const d = new Date(value + 'T12:00:00Z')
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString('en-US', { ...options, timeZone: 'UTC' })
}
function shortDate(value: string) { return formatDate(value, { month: 'short', day: 'numeric', year: 'numeric' }) }
function weekday(value: string) { return formatDate(value, { weekday: 'short' }) }
function shortMonth(value: string) { return formatDate(value, { month: 'short' }) }
function summarizeExercise(exercise: WorkoutExercise) {
  const validSets = exercise.sets.filter(set => set.targetReps.trim())
  if (!validSets.length) return exercise.sets.length + (exercise.sets.length === 1 ? ' set · target not entered' : ' sets · targets not entered')
  const targets = validSets.map(set => set.targetReps + ' ' + measurementUnit(exercise.mode) +
    (exercise.mode === 'weighted' && set.useMax && set.percent ? ' @ ' + set.percent + '%' : ''))
  if (validSets.length === exercise.sets.length && targets.every(target => target === targets[0])) {
    return exercise.sets.length + ' × ' + targets[0]
  }
  return exercise.sets.length + ' sets · ' + targets.slice(0, 3).join(' / ') + (targets.length > 3 ? ' / …' : '')
}

