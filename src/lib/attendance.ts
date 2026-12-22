export const ATTENDANCE_STATUSES = ['PRESENT','LATE','ABSENT'] as const
export type AttendanceStatus = typeof ATTENDANCE_STATUSES[number]
export type AttendanceRecord = {id?:string;athlete_id:string;attendance_date:string;status:AttendanceStatus}
export type AttendanceAthlete = {id:string;first_name:string;last_name:string;team_level:string|null}
export const attendanceLabels:Record<AttendanceStatus,string>={PRESENT:'Present',LATE:'Late',ABSENT:'Absent'}

export function attendanceDate(date=new Date()){
 return new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(date)
}
export function statusMap(logs:AttendanceRecord[]):Record<string,AttendanceStatus>{
 return Object.fromEntries(logs.map(log=>[log.athlete_id,log.status]))
}
export function attendanceChanges(date:string,saved:Record<string,AttendanceStatus>,draft:Record<string,AttendanceStatus>):AttendanceRecord[]{
 return Object.entries(draft).filter(([id,status])=>saved[id]!==status).map(([athlete_id,status])=>({athlete_id,attendance_date:date,status}))
}
export function filterAttendanceAthletes<T extends AttendanceAthlete>(athletes:T[],team:string,search:string){
 const q=search.trim().toLowerCase()
 return athletes.filter(a=>(team==='All'||(a.team_level||'').trim()===team)&&(!q||(a.first_name+' '+a.last_name).toLowerCase().includes(q)))
}
export function attendanceCounts(statuses:AttendanceStatus[]){
 const present=statuses.filter(s=>s==='PRESENT').length,late=statuses.filter(s=>s==='LATE').length,absent=statuses.filter(s=>s==='ABSENT').length
 const total=present+late+absent
 return {present,late,absent,total,rate:total?Math.round((present+late)*100/total):null}
}
export function buildAttendanceReport(athletes:AttendanceAthlete[],logs:AttendanceRecord[]){
 const byAthlete=new Map<string,AttendanceRecord[]>()
 logs.forEach(log=>{const list=byAthlete.get(log.athlete_id)||[];list.push(log);byAthlete.set(log.athlete_id,list)})
 const known=new Set(athletes.map(a=>a.id))
 const all=[...athletes,...Array.from(byAthlete.keys()).filter(id=>!known.has(id)).map(id=>({id,first_name:'Former',last_name:'athlete',team_level:null}))]
 return all.map(athlete=>{const records=(byAthlete.get(athlete.id)||[]).slice().sort((a,b)=>b.attendance_date.localeCompare(a.attendance_date));return {...athlete,records,...attendanceCounts(records.map(r=>r.status))}})
}
