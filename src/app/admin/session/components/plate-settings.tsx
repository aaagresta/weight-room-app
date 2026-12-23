import {AVAILABLE_PLATE_SIZES,exerciseEquipment,validPlateConfig,type PlateConfig} from '@/lib/plate-calculator'
import {isWeight,type Block} from '@/lib/live-training'

export function PlateSettings({config,setConfig,blocks,apply,canApply,changed,running,setup=false}:{config:PlateConfig;setConfig:(value:PlateConfig)=>void;blocks:Block[];apply:()=>void;canApply:boolean;changed:boolean;running:boolean;setup?:boolean}){
  const updateExercise=(index:number,enabled:boolean,barWeight?:number)=>setConfig({...config,exercises:{...config.exercises,[index]:{enabled,...(barWeight!==undefined?{barWeight}:{})}}})
  const valid=validPlateConfig(config)
  return <section className="es-panel es-plate-settings">
    <details>
      <summary><strong>Plate calculator</strong><span>{config.barWeight||'—'} lb bar · {config.plates.length} plate sizes {changed?'· Unsaved changes':''}</span></summary>
      <p className="es-muted">Athletes see exact plates per side on the TV and coach console. Enable for barbell exercises; turn off for dumbbells, machines or bodyweight exercises.</p>
      <div className="es-plate-equipment">
        <label>Default bar (lb)<input type="number" min={1} max={200} step={0.25} value={config.barWeight||''} onChange={e=>setConfig({...config,barWeight:Number(e.target.value)})}/></label>
        <fieldset><legend>Available plate sizes (lb)</legend><div className="es-plate-options">{AVAILABLE_PLATE_SIZES.map(size=><label key={size} className="es-check"><input type="checkbox" checked={config.plates.includes(size)} onChange={e=>setConfig({...config,plates:(e.target.checked?[...config.plates,size]:config.plates.filter(p=>p!==size)).sort((a,b)=>b-a)})}/>{size}</label>)}</div></fieldset>
      </div>
      {blocks.length>0&&<div className="es-plate-exercises">{blocks.flatMap(block=>block.exercises.filter(isWeight).map(ex=>{
        const equipment=exerciseEquipment(config,ex)
        const weight=config.exercises[String(ex.index)]?.barWeight
        return <div key={ex.index} className="es-plate-exercise">
          <label className="es-check"><input type="checkbox" checked={equipment.enabled} onChange={e=>updateExercise(ex.index,e.target.checked,weight)}/><span><strong>{ex.name}</strong><small>{block.name}</small></span></label>
          <label>Bar (lb)<input type="number" min={1} max={200} step={0.25} disabled={!equipment.enabled} placeholder={String(config.barWeight)} value={weight===undefined?'':weight} onChange={e=>updateExercise(ex.index,equipment.enabled,e.target.value===''?undefined:Number(e.target.value))} aria-label={'Bar weight for '+ex.name}/></label>
          {weight!==undefined&&<button type="button" onClick={()=>updateExercise(ex.index,equipment.enabled)}>Use default</button>}
        </div>
      }))}</div>}
      {!valid&&<p className="es-plate-invalid">Select at least one plate size and enter valid bar weights (1–200 lb, in 0.25 lb increments). </p>}
      <div className="es-actions">{!setup&&<button type="button" className="es-primary" disabled={!canApply||!valid||!changed} onClick={apply}>Apply to paused session</button>}<span className="es-muted">{setup?'Equipment settings will be included when you prepare the session.':running?'Pause the room before applying changes.':'Applying to a paused room does not reset the timer.'}</span></div>
    </details>
  </section>
}
