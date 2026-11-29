'use client'

import { formatSetTarget } from '@/lib/workout-logging'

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

function makeExercise(): WorkoutExercise {
  return {
    id: crypto.randomUUID(),
    name: '',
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
  const [exercises, setExercises] = useState<WorkoutExercise[]>([makeExercise()])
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
  }

  function addExercise() {
    setExercises((prev) => [...prev, makeExercise()])
  }

  function removeExercise(exerciseId: string) {
    setExercises((prev) => {
      const next = prev.filter((exercise) => exercise.id !== exerciseId)
      return next.length > 0 ? next : [makeExercise()]
    })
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

    const rebuiltExercises: WorkoutExercise[] =
      workout.workout_data?.exercises?.map((exercise, exerciseIndex) => ({
        id: `exercise-${exerciseIndex}-${crypto.randomUUID()}`,
        name: exercise.name,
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
    setMessage(duplicate ? 'Template copied into draft. Choose a new date and save.' : 'Editing workout.')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function saveWorkout(e: React.FormEvent) {
    e.preventDefault()
    setMessage('')

    if (saving) return
    if (process.env.NEXT_PUBLIC_MIXED_WORKOUTS_ENABLED !== 'true' && exercises.some(ex => ex.mode !== 'weighted')) { setMessage('Preview only: use Test draft to try this workout without changing live records.'); return }
    if (!date) { setMessage('Error: Choose a workout date.'); return }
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
    setMessage('Workout saved successfully.')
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

  const visibleWorkouts = savedWorkouts.filter(w => (activeFolder==='all' || (activeFolder==='unfiled' ? !folderLinks[w.id] : folderLinks[w.id]===activeFolder)) && (w.title+' '+w.team_level+' '+w.workout_date).toLowerCase().includes(search.toLowerCase()))
  const week = Array.from({length:7},(_,i)=> {const d=new Date((weekStart || date || today)+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+i);return d.toISOString().slice(0,10)})
  return (
    <div style={{ padding: 24, backgroundColor: '#f3f5f8', minHeight: '100vh', color: '#14233c' }}>
      <h1 style={{ marginBottom: 8 }}>Daily Workout Builder</h1>
      <p style={{ color: '#536278', marginBottom: 20 }}>
        Build a custom workout for a specific team and date using your exercise library and max percentages.
      </p>

      <div style={panelStyle}><h2 style={{marginTop:0}}>Training calendar · 7-day view</h2><label style={labelStyle}>Start date <input type="date" value={weekStart || date} onChange={e=>setWeekStart(e.target.value)} style={{...inputStyle,width:'auto'}} /></label><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,145px),1fr))',gap:8}}>{week.map(day=><div key={day} style={{...exercisePreviewStyle,borderColor:day===date?'#d6a62c':'#dbe1e9'}}><strong>{day}</strong>{savedWorkouts.filter(w=>w.workout_date===day && w.team_level===team).map(w=><button key={w.id} type="button" onClick={()=>startEditWorkout(w)} style={{...secondaryButtonStyle,display:'block',width:'100%',marginTop:6}}>{w.title}</button>)}<button type="button" onClick={()=>{if(editingWorkoutId){setEditingWorkoutId(null)}setDate(day);setMessage('Draft date selected. Save to schedule.')}} style={{...secondaryButtonStyle,marginTop:6}}>Use date</button></div>)}</div></div>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,480px),1fr))',gap:16,alignItems:'start'}}>
      <div style={panelStyle}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
            marginBottom: 12,
          }}
        >
          <h2 style={{ margin: 0 }}>
            {editingWorkoutId ? 'Edit Daily Workout' : 'Create Daily Workout'}
          </h2>

          {editingWorkoutId && (
            <button type="button" onClick={resetForm} style={secondaryButtonStyle}>
              Cancel Edit
            </button>
          )}
        </div>

        <form onSubmit={saveWorkout}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 145px), 1fr))',
              gap: 12,
              marginBottom: 16,
            }}
          >
            <div>
              <label style={labelStyle}>Date</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                style={inputStyle}
              />
            </div>

            <div>
              <label style={labelStyle}>Team</label>
              <select value={team} onChange={(e) => setTeam(e.target.value)} style={inputStyle}>
                <option value="Varsity">Varsity</option>
                <option value="JV">JV</option>
                <option value="Freshman">Freshman</option>
              </select>
            </div>

            <div>
              <label style={labelStyle}>Workout Title</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Example: Upper Body / Speed"
                style={inputStyle}
              />
            </div>
          </div>

          <label style={labelStyle}>Filter exercise library<input value={librarySearch} onChange={e=>setLibrarySearch(e.target.value)} placeholder="Search exercise or category" style={inputStyle}/></label>
          <div style={{ display: 'grid', gap: 12, marginBottom: 16 }}>
            {exercises.map((exercise) => (
              <div key={exercise.id} style={exerciseCardStyle}>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr auto',
                    gap: 10,
                    marginBottom: 12,
                    alignItems: 'center',
                  }}
                >
                  <select
                    value={exercise.name}
                    onChange={(e) => updateExerciseName(exercise.id, e.target.value)}
                    style={inputStyle}
                  >
                    <option value="">Select exercise</option>
                    {exerciseOptions.filter(option=>option.name===exercise.name || (option.name+' '+(option.category||'')).toLowerCase().includes(librarySearch.toLowerCase())).map((option) => (
                      <option key={option.id} value={option.name}>
                        {option.name}{option.category ? ` (${option.category})` : ''}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => removeExercise(exercise.id)}
                    style={deleteButtonStyle}
                  >
                    Remove Exercise
                  </button>
                </div>

                <label style={labelStyle}>Measurement type<select style={inputStyle} value={exercise.mode} onChange={e=>setExercises(prev=>prev.map(ex=>ex.id===exercise.id?{...ex,mode:measurementType(e.target.value),sets:[makeSet(1)]}:ex))}>{Object.entries(measurementTypes).map(([k,label])=><option key={k} value={k}>{label}</option>)}</select></label>
                <label style={labelStyle}>Coaching instructions<textarea style={inputStyle} value={exercise.description} onChange={e=>setExercises(prev=>prev.map(ex=>ex.id===exercise.id?{...ex,description:e.target.value}:ex))}/></label>
                <label style={labelStyle}>Exercise demonstration video (optional)<input type="url" value={exercise.videoUrl} placeholder="https://www.youtube.com/watch?v=…" onChange={e=>setExercises(prev=>prev.map(ex=>ex.id===exercise.id?{...ex,videoUrl:e.target.value}:ex))} style={{...inputStyle,marginTop:4}}/></label>
                {safeExerciseVideoUrl(exercise.videoUrl) && <a href={safeExerciseVideoUrl(exercise.videoUrl)!} target="_blank" rel="noopener noreferrer" style={{...assignLinkStyle,padding:'6px 10px',marginBottom:10}}>Preview video ↗</a>}
                <div style={{ display: 'grid', gap: 10 }}>
                  {exercise.sets.map((set) => (
                    <div
                      key={set.id}
                      style={{
                        border: '1px solid #3f3f46',
                        borderRadius: 10,
                        padding: 12,
                        backgroundColor: '#ffffff',
                      }}
                    >
                      <div style={{ marginBottom: 10, fontWeight: 700 }}>Set {set.setNumber}</div>

                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 105px), 1fr))',
                          gap: 10,
                          alignItems: 'center',
                        }}
                      >
                        <input
                          value={set.targetReps}
                          onChange={(e) =>
                            updateSetField(exercise.id, set.id, 'targetReps', e.target.value)
                          }
                          aria-label={exercise.mode==='timed'||exercise.mode==='duration'?'Seconds':exercise.mode==='distance'?'Yards':'Target reps'}
                          placeholder={exercise.mode==='timed'||exercise.mode==='duration'?'Seconds':exercise.mode==='distance'?'Yards':'Target reps'}
                          style={inputStyle}
                        />

                        {exercise.mode==='weighted' && <><input
                          value={set.percent}
                          onChange={(e) =>
                            updateSetField(exercise.id, set.id, 'percent', e.target.value)
                          }
                          placeholder="Percent (optional)"
                          style={inputStyle}
                        />

                        <select
                          value={set.useMax ? 'yes' : 'no'}
                          onChange={(e) =>
                            updateSetField(exercise.id, set.id, 'useMax', e.target.value === 'yes')
                          }
                          style={inputStyle}
                        >
                          <option value="no">No Max</option>
                          <option value="yes">Use Max</option>
                        </select>

                        <select
                          value={set.maxLift}
                          onChange={(e) =>
                            updateSetField(exercise.id, set.id, 'maxLift', e.target.value)
                          }
                          style={inputStyle}
                          disabled={!set.useMax}
                        >
                          <option value="">Choose max lift</option>
                          {MAIN_LIFTS.map((lift) => (
                            <option key={lift} value={lift}>
                              {lift}
                            </option>
                          ))}
                        </select>

                        </>}
                        <button
                          type="button"
                          onClick={() => removeSet(exercise.id, set.id)}
                          style={smallDeleteButtonStyle}
                        >
                          X
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div style={{ marginTop: 12 }}>
                  <button type="button" disabled={exercise.mode==='duration'} onClick={() => addSet(exercise.id)} style={buttonStyle}>
                    Add Set
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button type="button" onClick={addExercise} style={buttonStyle}>
              Add Exercise
            </button>

            <button type="button" style={buttonStyle} onClick={()=>{if(exercises.some(ex=>!ex.name.trim()||ex.sets.some(set=>!Number.isInteger(Number(set.targetReps))||Number(set.targetReps)<=0))){setMessage('Error: Select exercises and enter a positive whole-number target for every set.');return}try{localStorage.setItem('eagle-mixed-workout-demo-v1',JSON.stringify(exercises.map(ex=>({name:ex.name,mode:ex.mode,description:ex.description,videoUrl:safeExerciseVideoUrl(ex.videoUrl),sets:ex.sets.map(set=>({target:Number(set.targetReps)}))}))));window.location.assign('/workout-demo')}catch{setMessage('Error saving local test draft.')}}}>Test draft (no live data)</button>
            <button type="submit" disabled={saving} style={{...buttonStyle,backgroundColor:"#eab83e",color:"#10233f"}}>
              {editingWorkoutId ? 'Save Changes' : 'Save Workout'}
            </button>
          </div>
        </form>

        {message && (
          <p style={{ marginTop: 16, color: message.startsWith('Error') ? '#a61b1b' : '#166534' }}>
            {message}
          </p>
        )}
      </div>

      <div style={panelStyle}>
        <h2 style={{ marginTop: 0 }}>Saved workouts & reusable templates</h2><p style={{fontSize:12,color:'#536278'}}>Folders are saved in Supabase and shared with approved coaches. Moving a workout does not duplicate it.</p>
        <div style={{display:'flex',gap:8,marginBottom:12,flexWrap:'wrap'}}><input aria-label="New folder name" value={folderName} maxLength={80} onChange={e=>setFolderName(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();createFolder()}}} placeholder="New folder name" style={{...inputStyle,flex:'1 1 160px',width:'auto'}}/><button type="button" disabled={!foldersReady||folderBusy} onClick={createFolder} style={{...buttonStyle,background:'#eab83e'}}>+ New folder</button></div>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,130px),1fr))',gap:8,marginBottom:12}}>
        {[{id:'all',name:'All workouts'},{id:'unfiled',name:'Unfiled'},...folders].map(f=><div key={f.id} onDragOver={e=>{if(f.id!=='all'&&dragId.current){e.preventDefault();setDropFolder(f.id)}}} onDragLeave={()=>setDropFolder(null)} onDrop={e=>{e.preventDefault();if(f.id!=='all'&&dragId.current)moveWorkout(dragId.current,f.id==='unfiled'?'':f.id);dragId.current=null;setDropFolder(null)}} style={{border:'1px solid '+(activeFolder===f.id||dropFolder===f.id?'#b58b24':'#dbe1e9'),background:activeFolder===f.id||dropFolder===f.id?'#fff4d1':'#f8fafc',borderRadius:8,padding:8}}>
          <button type="button" aria-pressed={activeFolder===f.id} onClick={()=>setActiveFolder(f.id)} style={{...buttonStyle,border:0,background:'transparent',padding:4,width:'100%',textAlign:'left',overflowWrap:'anywhere'}}>📁 {f.name} <span style={{color:'#536278',fontSize:12}}>({savedWorkouts.filter(w=>f.id==='all'||(f.id==='unfiled'?!folderLinks[w.id]:folderLinks[w.id]===f.id)).length})</span></button>
          {f.id!=='all'&&f.id!=='unfiled'&&<div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button type="button" disabled={!foldersReady||folderBusy} onClick={()=>renameFolder(f.id)} style={{...secondaryButtonStyle,padding:4,fontSize:12}}>Rename</button><button type="button" disabled={!foldersReady||folderBusy} onClick={()=>removeFolder(f.id)} style={{...secondaryButtonStyle,padding:4,fontSize:12}}>Remove folder</button></div>}
        </div>)}</div>
        <div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button type="button" disabled={folderBusy} onClick={()=>void loadFolders()} style={secondaryButtonStyle}>Refresh shared folders</button>{legacyFolders&&<button type="button" disabled={!foldersReady||folderBusy||loading} onClick={()=>void importLocalFolders()} style={secondaryButtonStyle}>Import browser folders</button>}</div>
        <p role="status" style={{fontSize:13,color:'#536278'}}>{folderNotice||'Drag a workout card to a folder, or use its folder selector.'}</p><input aria-label="Search saved workouts" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search title, team or date" style={{...inputStyle,marginBottom:12}}/>

        {loading && <p>Loading workouts...</p>}

        {!loading && savedWorkouts.length === 0 && (
          <p style={{ color: '#536278' }}>No saved workouts yet.</p>
        )}

        {!loading && savedWorkouts.length > 0 && visibleWorkouts.length===0 && <p>No workouts in this view.</p>}
        {!loading && savedWorkouts.length > 0 && (
          <div style={{ display: 'grid', gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,240px),1fr))',gap: 10 }}>
            {visibleWorkouts.map((workout) => (
              <div key={workout.id} style={savedWorkoutCardStyle} draggable onDragStart={e=>{dragId.current=workout.id;e.dataTransfer.setData("text/plain",workout.id);e.dataTransfer.effectAllowed="move"}} onDragEnd={()=>{dragId.current=null;setDropFolder(null)}}>
                <div style={{ marginBottom: 10 }}>
                  <div style={{ fontSize: 20, fontWeight: 700 }}>{workout.title}</div>
                  <div style={{ color: '#536278' }}>
                    {workout.team_level} • {workout.workout_date}
                  </div>
                </div>

                <label style={{...labelStyle,fontSize:13}}>Move to folder<select disabled={!foldersReady||folderBusy} value={folderLinks[workout.id]||""} onChange={e=>moveWorkout(workout.id,e.target.value)} style={{...inputStyle,marginTop:4}}><option value="">Unfiled</option>{folders.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label><details style={{marginBottom:12}}><summary style={{cursor:'pointer'}}>View exercises</summary><div style={{ display: 'grid', gap: 6, marginTop:8 }}>
                  {workout.workout_data?.exercises?.map((exercise, index) => (
                    <div key={index} style={exercisePreviewStyle}>
                      <div style={{ fontWeight: 700 }}>{exercise.name}</div>
                      {safeExerciseVideoUrl(exercise.videoUrl) && <a href={safeExerciseVideoUrl(exercise.videoUrl)!} target="_blank" rel="noopener noreferrer" style={{color:'#10233f',fontSize:13}}>Watch demonstration ↗</a>}
                      <div style={{ color: '#536278' }}>
                        {exercise.sets
                          .map((set) => {
                            return formatSetTarget(set, measurementType(exercise.mode))
                          })
                          .join(' | ')}
                      </div>
                    </div>
                  ))}
                </div></details>

                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
  <a
    href={`/admin/assignments?workoutId=${workout.id}`}
    style={assignLinkStyle}
  >
    Assign Workout
  </a>

  <button onClick={() => startEditWorkout(workout,true)} style={buttonStyle}>Use as template</button>
  <button onClick={() => startEditWorkout(workout)} style={buttonStyle}>
    Edit Workout
  </button>

  <button onClick={() => deleteWorkout(workout.id)} style={deleteButtonStyle}>
    Delete Workout
  </button>
</div>
              </div>
            ))}
          </div>
        )}
      </div>
      </div>
    </div>
  )
}

const panelStyle: React.CSSProperties = {
  border: '1px solid #3f3f46',
  borderRadius: 12,
  padding: 16,
  marginBottom: 20,
  backgroundColor: '#ffffff',
}

const exerciseCardStyle: React.CSSProperties = {
  border: '1px solid #52525b',
  borderRadius: 12,
  padding: 16,
  backgroundColor: '#ffffff',
}

const savedWorkoutCardStyle: React.CSSProperties = {
  border: '1px solid #52525b',
  borderRadius: 12,
  padding: 16,
  backgroundColor: '#ffffff',
}

const exercisePreviewStyle: React.CSSProperties = {
  border: '1px solid #3f3f46',
  borderRadius: 10,
  padding: 12,
  backgroundColor: '#ffffff',
}

const labelStyle: React.CSSProperties = {
  display: 'block',
  marginBottom: 6,
  color: '#536278',
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
  padding: 10,
  borderRadius: 10,
  border: '1px solid #52525b',
  backgroundColor: '#ffffff',
  color: '#14233c',
}

const buttonStyle: React.CSSProperties = {
  padding: '12px 16px',
  borderRadius: 10,
  border: '1px solid #52525b',
  backgroundColor: '#ffffff',
  color: '#14233c',
  cursor: 'pointer',
}

const secondaryButtonStyle: React.CSSProperties = {
  padding: '12px 16px',
  borderRadius: 10,
  border: '1px solid #52525b',
  backgroundColor: '#ffffff',
  color: '#14233c',
  cursor: 'pointer',
}

const deleteButtonStyle: React.CSSProperties = {
  padding: '12px 16px',
  borderRadius: 10,
  border: '1px solid #991b1b',
  backgroundColor: '#991b1b',
  color: '#ffffff',
  cursor: 'pointer',
}
const assignLinkStyle: React.CSSProperties = {
  padding: '12px 16px',
  borderRadius: 10,
  border: '1px solid #2563eb',
  backgroundColor: '#10233f',
  color: '#ffffff',
  cursor: 'pointer',
  textDecoration: 'none',
  display: 'inline-block',
}
const smallDeleteButtonStyle: React.CSSProperties = {
  padding: '10px 12px',
  borderRadius: 8,
  border: '1px solid #991b1b',
  backgroundColor: '#991b1b',
  color: '#ffffff',
  cursor: 'pointer',
}