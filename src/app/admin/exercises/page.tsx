"use client";

import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { supabase } from "@/lib/supabase";

type Ex = { id: string; name: string; category: string | null; default_unit: string | null };
const suggestions = ["Upper Body", "Lower Body", "Core", "Olympic Lifts", "Speed & Agility", "Plyometrics", "Conditioning", "Mobility", "Accessory"];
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
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [opened, setOpened] = useState<string[]>([]);
  const [formOpen, setFormOpen] = useState(false);

  async function load() {
    setLoading(true);
    const { data, error } = await supabase.from("exercise_library").select("id, name, category, default_unit").order("name", { ascending: true });
    if (error) setError(error.message);
    else setItems((data ?? []) as Ex[]);
    setLoading(false);
  }
  useEffect(() => { void load(); }, []);

  const categories = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of items) if (!map.has(categoryKey(item))) map.set(categoryKey(item), categoryOf(item));
    return Array.from(map.entries()).sort((a,b) => a[1].localeCompare(b[1]));
  }, [items]);
  const choices = useMemo(() => {
    const map = new Map<string,string>(categories.filter(([k]) => k !== "uncategorized"));
    for (const label of suggestions) if (!map.has(label.toLowerCase())) map.set(label.toLowerCase(), label);
    return Array.from(map.values()).sort((a,b) => a.localeCompare(b));
  }, [categories]);
  const groups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return categories.filter(([key]) => !filter || key === filter).map(([key,label]) => ({
      key,label, exercises: items.filter(x => categoryKey(x) === key && (!q || (x.name + " " + categoryOf(x)).toLowerCase().includes(q)))
    })).filter(g => g.exercises.length);
  }, [items,categories,filter,search]);
  const visibleCount = groups.reduce((n,g) => n+g.exercises.length,0);

  async function addExercise(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(""); setNotice("");
    if (!name.trim()) { setError("Exercise name required."); return; }
    const chosen = (category === "__new" ? custom : category).trim();
    if (category === "__new" && !chosen) { setError("Enter a category name."); return; }
    if (items.some(x => x.name.trim().toLowerCase() === name.trim().toLowerCase())) { setError("An exercise with this name already exists in this library."); return; }
    setBusy(true);
    try {
      const { error } = await supabase.from("exercise_library").insert({ name:name.trim(), category:chosen || null, default_unit:unit });
      if (error) { setError(error.message); return; }
      setName(""); setCustom(""); setCategory(""); setUnit("lb"); setFormOpen(false);
      setSearch(""); setFilter(""); setOpened([chosen.toLowerCase() || "uncategorized"]);
      setNotice("Exercise added."); await load();
    } finally { setBusy(false); }
  }
  async function remove(x: Ex) {
    if (busy || !window.confirm("Delete " + x.name + " from the exercise library?")) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const { data,error } = await supabase.from("exercise_library").delete().eq("id",x.id).select("id");
      if (error || !data?.length) { setError(error?.message || "Exercise was not deleted. Check your permissions."); return; }
      setNotice("Exercise removed from the library."); await load();
    } finally { setBusy(false); }
  }
  const isOpen = (key:string) => !!search.trim() || !!filter || opened.includes(key);
  return <section className="el">
    <header className="el-hero"><div><small>VALLEY CHRISTIAN • STRENGTH & CONDITIONING</small><h1>Exercise Library</h1><p>Organize your training movements and find the right exercise quickly.</p></div><button className="el-gold" onClick={()=>setFormOpen(v=>!v)} aria-expanded={formOpen}>{formOpen?"Close form":"+ Add exercise"}</button></header>
    {error && <p className="el-error" role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    <div className="el-stats"><div><small>Total exercises</small><strong>{items.length}</strong></div><div><small>Categories</small><strong>{categories.length}</strong></div><div><small>Matching exercises</small><strong>{visibleCount}</strong></div></div>
    {formOpen && <form className="el-panel" onSubmit={addExercise}><h2>Add exercise</h2><div className="el-form"><label>Exercise name<input required value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Back Squat"/></label><label>Category<select value={category} onChange={e=>setCategory(e.target.value)}><option value="">Uncategorized</option>{choices.map(c=><option key={c}>{c}</option>)}<option value="__new">+ Create custom category</option></select></label>{category==="__new"&&<label>New category<input required value={custom} onChange={e=>setCustom(e.target.value)} /></label>}<label>Unit<select value={unit} onChange={e=>setUnit(e.target.value)}><option value="lb">lb</option><option value="kg">kg</option><option value="bodyweight">Bodyweight</option></select></label></div><button className="el-gold" disabled={busy} type="submit">Save exercise</button></form>}
    <div className="el-panel"><div className="el-toolbar"><label>Search exercises<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search by name or category"/></label><label>Category<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="">All categories</option>{categories.map(([k,c])=><option key={k} value={k}>{c}</option>)}</select></label><button onClick={()=>{setOpened([]);setSearch("");setFilter("")}}>Reset & collapse</button></div>
    {loading?<p role="status">Loading library…</p>:!groups.length?<p>No matching exercises.</p>:<div className="el-groups">{groups.map(g=><section className="el-group" key={g.key}><button className="el-heading" aria-expanded={isOpen(g.key)} onClick={()=>{if(search.trim()||filter){setSearch("");setFilter("");setOpened(opened.filter(k=>k!==g.key));}else setOpened(prev=>prev.includes(g.key)?prev.filter(k=>k!==g.key):[...prev,g.key]);}}><span>{g.label} <small>{g.exercises.length} exercises</small></span><span aria-hidden="true">{isOpen(g.key)?"−":"+"}</span></button>{isOpen(g.key)&&<div className="el-grid">{g.exercises.map(x=><article key={x.id}><div><strong>{x.name}</strong><small>{x.default_unit || "No unit specified"}</small></div><button disabled={busy} aria-label={"Delete "+x.name} onClick={()=>void remove(x)}>Delete</button></article>)}</div>}</section>)}</div>}</div>
    <style jsx global>{`
      .el{background:#f3f5f8;color:#14233c;padding:clamp(12px,2.5vw,30px);border-radius:12px;font-family:Arial,sans-serif}.el *{box-sizing:border-box}.el-hero{background:#10233f;color:white;border-bottom:4px solid #eab83e;border-radius:10px;padding:24px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:16px}.el-hero small{color:#f3c64f;font-size:11px;letter-spacing:1px;font-weight:800}.el-hero h1{font-size:32px;margin:8px 0}.el-hero p{margin:0;color:#dbe5f0}.el button{cursor:pointer;border:1px solid #cbd5e1;background:white;color:#10233f;border-radius:7px;padding:9px 12px;font-weight:700}.el button:disabled{opacity:.5;cursor:wait}.el button:focus-visible{outline:3px solid #b68a16}.el button.el-gold{background:#eab83e;border-color:#eab83e}.el-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:12px;margin:16px 0}.el-stats>div,.el-panel{background:white;border:1px solid #dbe1e9;border-radius:10px;padding:16px}.el-stats small,.el article small{display:block;color:#536278;font-size:12px;margin-bottom:5px}.el-stats strong{font-size:26px}.el-panel{margin-top:14px}.el-panel h2{margin-top:0;font-size:20px}.el-toolbar,.el-form{display:flex;gap:12px;flex-wrap:wrap;align-items:end;margin-bottom:16px}.el label{display:block;flex:1 1 190px;font-size:13px;font-weight:700}.el input,.el select{display:block;margin-top:5px;width:100%;padding:10px;background:white;color:#14233c;border:1px solid #cbd5e1;border-radius:6px}.el-groups{display:grid;gap:9px}.el-group{border:1px solid #dbe1e9;border-radius:8px;overflow:hidden}.el button.el-heading{width:100%;border:0;border-radius:0;background:#eef2f7;padding:14px;display:flex;justify-content:space-between;align-items:center;text-align:left;font-size:16px}.el-heading small{color:#536278;font-size:12px;margin-left:10px;font-weight:400}.el-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:8px;padding:12px}.el article{display:flex;align-items:center;justify-content:space-between;gap:8px;border:1px solid #dbe1e9;border-radius:7px;padding:12px;min-width:0}.el article strong{overflow-wrap:anywhere}.el article small{margin:4px 0 0}.el article button{font-size:12px;color:#991b1b}.el-error{color:#991b1b}
    `}</style>
  </section>;
}
