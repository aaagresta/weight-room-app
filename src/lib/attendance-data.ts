import {supabase} from '@/lib/supabase'
import type {AttendanceRecord} from '@/lib/attendance'

export const ATTENDANCE_PAGE_SIZE=500
export async function loadAttendanceRecords(from='',to=''){
 const all:AttendanceRecord[]=[]
 for(let offset=0;;offset+=ATTENDANCE_PAGE_SIZE){
  let q=supabase.from('player_attendance_logs').select('id,athlete_id,attendance_date,status').order('id',{ascending:true}).range(offset,offset+ATTENDANCE_PAGE_SIZE-1)
  if(from)q=q.gte('attendance_date',from)
  if(to)q=q.lte('attendance_date',to)
  const {data,error}=await q
  if(error)throw new Error(error.message)
  const rows=(data||[]) as AttendanceRecord[]
  all.push(...rows)
  if(rows.length<ATTENDANCE_PAGE_SIZE)return all
 }
}
