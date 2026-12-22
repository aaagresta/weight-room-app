import type {Exercise} from './live-training'

export type PlateConfig = {
  barWeight: number
  plates: number[]
  exercises: Record<string,{enabled:boolean;barWeight?:number}>
}
export type PlateResult = {
  barWeight: number
  plates: {weight:number;count:number}[]
  exact: boolean
  reason?: string
}

export const AVAILABLE_PLATE_SIZES = [55,45,35,25,20,15,10,5,2.5,1.25]
export function defaultPlateConfig():PlateConfig {
  return {barWeight:45,plates:[45,35,25,10,5,2.5],exercises:{}}
}

// Use integer quarter-pound units rather than floating-point weight sums.
const units=(n:number)=>Math.round(n*4)
function quarter(n:number){return Number.isFinite(n)&&Math.abs(n*4-units(n))<1e-8}
export function validBarWeight(n:number){return quarter(n)&&n>=1&&n<=200}
export function validPlateConfig(config:PlateConfig){
  return validBarWeight(config.barWeight)&&config.plates.length>0&&
    config.plates.every(p=>quarter(p)&&p>0&&p<=100)&&
    Object.values(config.exercises).every(e=>e.barWeight===undefined||validBarWeight(e.barWeight))
}
export function defaultPlateEnabled(exercise:Exercise){
  if(exercise.mode&&exercise.mode!=='weighted')return false
  const name=exercise.name.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()
  if(/\b(dumbbells?|db|kettlebells?|kb|machines?|smith|cable|landmine|trap|hex|safety|belt|goblet|bodyweight|band|plate|sled)\b/.test(name))return false
  return /\bbarbell\b/.test(name)||/\b(bench press|(?:back|front|box|pause|overhead) squat|deadlift|(?:hang|power|squat) clean|clean and jerk|(?:hang|power) snatch|overhead press|ohp|push press|military press|rdl|romanian deadlift)\b/.test(name)||name==='bench'||name==='squat'||name==='clean'||name==='snatch'
}
export function exerciseEquipment(config:PlateConfig,exercise:Exercise&{index:number}){
  const override=config.exercises[String(exercise.index)]
  return {
    enabled:(!exercise.mode||exercise.mode==='weighted')&&(override?.enabled??defaultPlateEnabled(exercise)),
    barWeight:override?.barWeight??config.barWeight,
  }
}

// Find an exact equal load on both sides with the fewest plates. A dynamic
// program handles plate combinations where a largest-first greedy choice fails.
// The calculation assumes matched pairs are available, not inventory counts.
export function calculatePlates(total:number,barWeight:number,plateSizes:number[]):PlateResult{
  const unavailable=(reason:string):PlateResult=>({barWeight,plates:[],exact:false,reason})
  if(!validBarWeight(barWeight))return unavailable('Invalid bar weight')
  if(!Number.isFinite(total)||total<barWeight)return unavailable('Target is below bar weight')
  if(total>2000||!quarter(total))return unavailable('Target is outside supported load increments')
  const difference=units(total)-units(barWeight)
  if(!difference)return {barWeight,plates:[],exact:true}
  if(difference%2!==0)return unavailable('Cannot split evenly')
  const target=difference/2
  const plates=[...new Set(plateSizes.filter(p=>quarter(p)&&p>0&&p<=100).map(units))].sort((a,b)=>b-a)
  const counts=new Int32Array(target+1).fill(100000)
  const choice=new Int32Array(target+1)
  counts[0]=0
  for(let weight=1;weight<=target;weight++){
    for(const p of plates){
      if(p<=weight&&counts[weight-p]+1<counts[weight]){
        counts[weight]=counts[weight-p]+1;choice[weight]=p
      }
    }
  }
  if(!choice[target])return unavailable('No exact match with selected plates')
  const result=new Map<number,number>()
  for(let left=target;left>0;){
    const p=choice[left]
    result.set(p,(result.get(p)||0)+1);left-=p
  }
  return {barWeight,exact:true,plates:[...result].sort(([a],[b])=>b-a).map(([p,count])=>({weight:p/4,count}))}
}
export function plateBreakdown(config:PlateConfig|undefined,exercise:Exercise&{index:number},total:number|null|undefined):PlateResult|null{
  if(total==null)return null
  const cfg=config??defaultPlateConfig()
  const equipment=exerciseEquipment(cfg,exercise)
  if(!equipment.enabled)return null
  return calculatePlates(total,equipment.barWeight,cfg.plates)
}
export function plateText(result:PlateResult){
  if(!result.exact)return 'Check load · '+result.reason
  if(!result.plates.length)return 'Bar only · '+result.barWeight+' lb'
  return 'Per side: '+result.plates.map(({weight,count})=>count>1?weight+' × '+count:weight).join(' + ')+' lb'
}
