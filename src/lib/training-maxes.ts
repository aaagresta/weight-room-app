import {supabase} from '@/lib/supabase'
import {normalizedLift,type SessionData} from '@/lib/live-training'

// Use the same newest valid recorded max for drafting groups and preparing
// the room. Page each batch so older entries cannot truncate later athletes.
export async function fetchTrainingMaxes(athleteIds:string[]):Promise<SessionData['maxes']>{
 const ids=[...new Set(athleteIds)],result:SessionData['maxes']={}
 const batchSize=70,pageSize=500
 for(let i=0;i<ids.length;i+=batchSize){
  const batch=ids.slice(i,i+batchSize)
  for(let offset=0;;offset+=pageSize){
   const {data,error}=await supabase.from('player_lift_maxes').select('id,athlete_id,lift_name,max_weight,tested_on,created_at').in('athlete_id',batch).order('tested_on',{ascending:false,nullsFirst:false}).order('created_at',{ascending:false}).order('id',{ascending:true}).range(offset,offset+pageSize-1)
   if(error)throw new Error(error.message)
   for(const x of data||[]){
    if(typeof x.lift_name!=='string'||!x.lift_name.trim())continue
    const key=normalizedLift(x.lift_name),weight=Number(x.max_weight)
    if(!Number.isFinite(weight)||weight<=0)continue
    result[x.athlete_id]??={}
    if(result[x.athlete_id][key]===undefined)result[x.athlete_id][key]=weight
   }
   if((data||[]).length<pageSize)break
  }
 }
 return result
}
