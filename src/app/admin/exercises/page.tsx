"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { safeExerciseVideoUrl } from "@/lib/exercise-video";
import { measurementTypes, measurementType, type MeasurementType } from "@/lib/exercise-measurement";
import { supabase } from "@/lib/supabase";

type Ex = { id: string; name: string; category: string | null; default_unit: string | null; description?: string; video_url?: string; measurement_type?: MeasurementType };
const previewKey = "eagle-exercise-library-preview-v2";
const categoryOf = (x: Ex) => x.category?.trim() || "Uncategorized";
const categoryKey = (x: Ex) => categoryOf(x).toLowerCase();

export default function AdminExercisesPage() {
  const [items, setItems] = useState<Ex[]>([]);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [custom, setCustom] = useState("");
  const [unit, setUnit] = useState("lb");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving,setSaving]=useState(false);
  const [available,setAvailable]=useState(false);
  const lock=useRef(false);
  const busy=loading||saving||!available;
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [opened, setOpened] = useState<string[]>([]);
  const [formOpen, setFormOpen] = useState(false);
  const [extraCategories,setExtraCategories] = useState<string[]>([]);
  const [editing,setEditing] = useState<string|null>(null);
  const [description,setDescription] = useState("");
  const [mode,setMode] = useState<MeasurementType>("weighted");
  const [video,setVideo] = useState("");
  const [manage,setManage] = useState(false);
  const [newCategory,setNewCategory] = useState("");
  const [categoryRows,setCategoryRows]=useState<{id:string;name:string}[]>([]);
  const [localDraft,setLocalDraft]=useState(false);
  async function load(){
    setLoading(true);
    const [ex,cat]=await Promise.all([
      supabase.from("exercise_library").select("id,name,category,default_unit,description,video_url,measurement_type").order("name"),
      supabase.from("exercise_library_categories").select("id,name").order("name")
    ]);
    if(ex.error||cat.error){setAvailable(false);setError("Unable to load shared library: "+(ex.error||cat.error)?.message);setLoading(false);return false;}
    setItems((ex.data||[]) as Ex[]);setCategoryRows(cat.data||[]);setExtraCategories((cat.data||[]).map(c=>c.name));
    setAvailable(true);setLoading(false);
    try{setLocalDraft(!!localStorage.getItem(previewKey));}catch{}
    return true;
  }
  async function run(action:()=>Promise<void>,success:string){
    if(busy||lock.current)return false;
    lock.current=true;setSaving(true);setError("");setNotice("");
    try{await action();const ok=await load();if(ok)setNotice(success);return ok;}
    catch(e){setError((e as {message?:string})?.message||"Unable to save changes.");await load();return false;}
    finally{lock.current=false;setSaving(false);}
  }
  useEffect(() => { void load(); }, []);

  const categories = useMemo(() => {
    const map = new Map<string, string>();
    for (const label of extraCategories) map.set(label.toLowerCase(),label);
    for (const item of items) if (!map.has(categoryKey(item))) map.set(categoryKey(item), categoryOf(item));
    return Array.from(map.entries()).sort((a,b) => a[1].localeCompare(b[1]));
  }, [items,extraCategories]);
  const choices = useMemo(() => {
    const map = new Map<string,string>(categories.filter(([k]) => k !== "uncategorized"));
    return Array.from(map.values()).sort((a,b) => a.localeCompare(b));
  }, [categories]);
  const groups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return categories.filter(([key]) => !filter || key === filter).map(([key,label]) => ({
      key,label, exercises: items.filter(x => categoryKey(x) === key && (!q || (x.name + " " + categoryOf(x)).toLowerCase().includes(q)))
    })).filter(g => !q || g.exercises.length || g.label.toLowerCase().includes(q));
  }, [items,categories,filter,search]);
  const visibleCount = groups.reduce((n,g) => n+g.exercises.length,0);

  function resetEditor(){setEditing(null);setName("");setCategory("");setCustom("");setUnit("lb");setMode("weighted");setDescription("");setVideo("");}
  function edit(x:Ex){setEditing(x.id);setName(x.name);setCategory(categoryKey(x)==="uncategorized"?"":(categories.find(([k])=>k===categoryKey(x))?.[1]||x.category?.trim()||""));setUnit(x.default_unit||"lb");setMode(measurementType(x.measurement_type,x.default_unit));setDescription(x.description||"");setVideo(x.video_url||"");setFormOpen(true);window.scrollTo({top:0,behavior:"smooth"});}
  function validCategory(value:string, except?:string){return value.length>0 && value.length<=100 && !["uncategorized","__new"].includes(value.toLowerCase()) && !categories.some(([k])=>k===value.toLowerCase()&&k!==except);}
  async function changeCategory(key?:string,remove=false){
    const old=categoryRows.find(c=>c.name.trim().toLowerCase()===key);
    if(key&&!old){setError("This category is not registered. Refresh the library.");return;}
    const value=remove?"":(key?window.prompt("Rename category",old?.name):newCategory)?.trim();
    if(value==null)return;
    if(remove&&!window.confirm("Remove this shared category? Exercises will be moved to Uncategorized."))return;
    if(!remove&&!validCategory(value,key)){setError("Enter a unique category name, up to 100 characters.");return;}
    const ok=await run(async()=>{
      const result=remove&&old?await supabase.from("exercise_library_categories").delete().eq("id",old.id).select("id").single():old?await supabase.from("exercise_library_categories").update({name:value}).eq("id",old.id).select("id").single():await supabase.from("exercise_library_categories").insert({name:value}).select("id").single();
      if(result.error)throw result.error;
    },remove?"Category removed. Exercises preserved.":"Shared category saved.");
    if(ok){setNewCategory("");setFilter("");setOpened([]);resetEditor();setFormOpen(false);}
  }
  async function addExercise(e:FormEvent){
    e.preventDefault();setError("");setNotice("");
    if(!name.trim()){setError("Exercise name required.");return;}
    if(video.trim()&&!safeExerciseVideoUrl(video)){setError("Enter a valid HTTPS video link.");return;}
    const chosen=(category==="__new"?custom:category).trim();
    if(category==="__new"&&!validCategory(chosen)){setError("Enter a unique category name.");return;}
    if(items.some(x=>x.id!==editing&&x.name.trim().toLowerCase()===name.trim().toLowerCase())){setError("An exercise with that name already exists.");return;}
    const row={name:name.trim(),category:chosen||null,default_unit:mode==="weighted"?unit:mode==="timed"||mode==="duration"?"seconds":mode==="distance"?"yards":"bodyweight",measurement_type:mode,description:description.trim(),video_url:safeExerciseVideoUrl(video)||null};
    const ok=await run(async()=>{
      if(category==="__new"){const {error}=await supabase.from("exercise_library_categories").insert({name:chosen}).select("id").single();if(error)throw error;}
      const result=editing?await supabase.from("exercise_library").update(row).eq("id",editing).select("id").single():await supabase.from("exercise_library").insert(row).select("id").single();
      if(result.error)throw result.error;
    },"Exercise saved to the shared library.");
    if(ok){resetEditor();setFormOpen(false);setSearch("");setFilter("");setOpened([(chosen||"Uncategorized").toLowerCase()]);}
  }
  async function remove(x:Ex){
    if(!window.confirm("Delete "+x.name+" from the shared exercise library? Existing saved workout prescriptions are not rewritten."))return;
    await run(async()=>{const {error}=await supabase.from("exercise_library").delete().eq("id",x.id).select("id").single();if(error)throw error;},"Exercise removed.");
  }
  const isOpen = (key:string) => !!search.trim() || !!filter || opened.includes(key);
  return <section className="el">
    <header className="el-hero"><div><small>VALLEY CHRISTIAN • STRENGTH & CONDITIONING</small><h1>Exercise Library</h1><p>Organize your training movements and find the right exercise quickly.</p></div><button className="el-gold" onClick={()=>{resetEditor();setFormOpen(v=>!v)}} aria-expanded={formOpen}>{formOpen?"Close form":"+ Add exercise"}</button></header>
    <p>Shared library: edits are saved to Supabase and available to approved coaches. <button disabled={loading||saving} onClick={()=>void load()}>Refresh library</button></p>
    {localDraft&&<p role="status">Earlier browser-only edits have been retained locally, not automatically imported. Re-enter any desired changes in the shared library.</p>}
    <button onClick={()=>setManage(v=>!v)} aria-expanded={manage}>Manage categories</button>
    {manage&&<section className="el-panel"><h2>Manage categories</h2><div className="el-toolbar"><label>New category<input value={newCategory} onChange={e=>setNewCategory(e.target.value)} /></label><button disabled={busy} onClick={()=>changeCategory()}>Create category</button></div>{categories.filter(([k])=>k!=="uncategorized").map(([k,c])=><div className="el-category-row" key={k}><strong>{c}</strong><span>{items.filter(x=>categoryKey(x)===k).length} exercises</span><button disabled={busy} onClick={()=>changeCategory(k)}>Rename</button><button disabled={busy} onClick={()=>changeCategory(k,true)}>Delete category</button></div>)}</section>}
    {error && <p className="el-error" role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    <div className="el-stats"><div><small>Total exercises</small><strong>{items.length}</strong></div><div><small>Categories</small><strong>{categories.length}</strong></div><div><small>Matching exercises</small><strong>{visibleCount}</strong></div></div>
    {formOpen && <form className="el-panel" onSubmit={addExercise}><h2>{editing?"Edit exercise":"Add exercise"}</h2><div className="el-form"><label>Exercise name<input required value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Back Squat"/></label><label>Category<select value={category} onChange={e=>setCategory(e.target.value)}><option value="">Uncategorized</option>{choices.map(c=><option key={c}>{c}</option>)}<option value="__new">+ Create custom category</option></select></label>{category==="__new"&&<label>New category<input required value={custom} onChange={e=>setCustom(e.target.value)} /></label>}<label>Measurement type<select value={mode} onChange={e=>setMode(measurementType(e.target.value))}>{Object.entries(measurementTypes).map(([k,label])=><option key={k} value={k}>{label}</option>)}</select></label>{mode==="weighted"&&<label>Unit<select value={unit} onChange={e=>setUnit(e.target.value)}><option value="lb">lb</option><option value="kg">kg</option><option value="bodyweight">Bodyweight</option></select></label>}</div><label>Exercise description / coaching cues<textarea rows={3} value={description} onChange={e=>setDescription(e.target.value)} /></label><label>Demonstration video link<input type="url" value={video} onChange={e=>setVideo(e.target.value)} placeholder="https://..." /></label>{safeExerciseVideoUrl(video)&&<a href={safeExerciseVideoUrl(video)!} target="_blank" rel="noopener noreferrer">Preview video</a>}<div style={{marginTop:12}}><button className="el-gold" disabled={busy} type="submit">Save exercise</button> <button type="button" onClick={()=>{resetEditor();setFormOpen(false)}}>Cancel</button></div></form>}
    <div className="el-panel"><div className="el-toolbar"><label>Search exercises<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search by name or category"/></label><label>Category<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="">All categories</option>{categories.map(([k,c])=><option key={k} value={k}>{c}</option>)}</select></label><button onClick={()=>{setOpened([]);setSearch("");setFilter("")}}>Reset & collapse</button></div>
    {loading?<p role="status">Loading library…</p>:!groups.length?<p>No matching exercises.</p>:<div className="el-groups">{groups.map(g=><section className="el-group" key={g.key}><button className="el-heading" aria-expanded={isOpen(g.key)} onClick={()=>{if(search.trim()||filter){setSearch("");setFilter("");setOpened(opened.filter(k=>k!==g.key));}else setOpened(prev=>prev.includes(g.key)?prev.filter(k=>k!==g.key):[...prev,g.key]);}}><span>{g.label} <small>{g.exercises.length} exercises</small></span><span aria-hidden="true">{isOpen(g.key)?"−":"+"}</span></button>{isOpen(g.key)&&<div className="el-grid">{g.exercises.map(x=><article key={x.id}><div><strong>{x.name}</strong><small>{measurementTypes[measurementType(x.measurement_type,x.default_unit)]} · {x.default_unit || "No unit specified"}</small>{x.description&&<details><summary>Coaching instructions</summary><p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{x.description}</p></details>}{safeExerciseVideoUrl(x.video_url)&&<a href={safeExerciseVideoUrl(x.video_url)!} target="_blank" rel="noopener noreferrer">Watch demonstration</a>}</div><div style={{display:"flex",gap:4,flexWrap:"wrap"}}><button onClick={()=>edit(x)}>Edit</button><button disabled={busy} aria-label={"Delete "+x.name} onClick={()=>void remove(x)}>Delete</button></div></article>)}</div>}</section>)}</div>}</div>
    <style jsx global>{`
      .el{background:#f3f5f8;color:#14233c;padding:clamp(12px,2.5vw,30px);border-radius:12px;font-family:Arial,sans-serif}.el *{box-sizing:border-box}.el-hero{background:#10233f;color:white;border-bottom:4px solid #eab83e;border-radius:10px;padding:24px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:16px}.el-hero small{color:#f3c64f;font-size:11px;letter-spacing:1px;font-weight:800}.el-hero h1{font-size:32px;margin:8px 0}.el-hero p{margin:0;color:#dbe5f0}.el button{cursor:pointer;border:1px solid #cbd5e1;background:white;color:#10233f;border-radius:7px;padding:9px 12px;font-weight:700}.el button:disabled{opacity:.5;cursor:wait}.el button:focus-visible{outline:3px solid #b68a16}.el button.el-gold{background:#eab83e;border-color:#eab83e}.el-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:12px;margin:16px 0}.el-stats>div,.el-panel{background:white;border:1px solid #dbe1e9;border-radius:10px;padding:16px}.el-stats small,.el article small{display:block;color:#536278;font-size:12px;margin-bottom:5px}.el-stats strong{font-size:26px}.el-panel{margin-top:14px}.el-panel h2{margin-top:0;font-size:20px}.el-toolbar,.el-form{display:flex;gap:12px;flex-wrap:wrap;align-items:end;margin-bottom:16px}.el label{display:block;flex:1 1 190px;font-size:13px;font-weight:700}.el input,.el select,.el textarea{display:block;margin-top:5px;width:100%;padding:10px;background:white;color:#14233c;border:1px solid #cbd5e1;border-radius:6px}.el-groups{display:grid;gap:9px}.el-group{border:1px solid #dbe1e9;border-radius:8px;overflow:hidden}.el button.el-heading{width:100%;border:0;border-radius:0;background:#eef2f7;padding:14px;display:flex;justify-content:space-between;align-items:center;text-align:left;font-size:16px}.el-heading small{color:#536278;font-size:12px;margin-left:10px;font-weight:400}.el-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:8px;padding:12px}.el article{display:flex;align-items:center;justify-content:space-between;gap:8px;border:1px solid #dbe1e9;border-radius:7px;padding:12px;min-width:0}.el article strong{overflow-wrap:anywhere}.el article small{margin:4px 0 0}.el article button{font-size:12px;color:#991b1b}.el-error{color:#991b1b}.el-category-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap;border-top:1px solid #dbe1e9;padding:10px 0}.el-category-row strong{flex:1}.el article a,.el article summary{font-size:12px;color:#164e96;cursor:pointer}.el article>div:first-child{min-width:0;flex:1}
    `}</style>
  </section>;
}
