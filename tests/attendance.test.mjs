import test from 'node:test'
import assert from 'node:assert/strict'
import {attendanceDate,statusMap,attendanceChanges,attendanceCounts,filterAttendanceAthletes,buildAttendanceReport} from '../src/lib/attendance.ts'
const athletes=[{id:'a',first_name:'Bobby',last_name:'Kelly',team_level:'Varsity'},{id:'b',first_name:'Sam',last_name:'Jones',team_level:'JV'},{id:'c',first_name:'Chris',last_name:'Day',team_level:'Varsity'}]
const log=(athlete_id,attendance_date,status)=>({athlete_id,attendance_date,status})
test('attendance date follows the Youngstown calendar rather than UTC',()=>{
 assert.equal(attendanceDate(new Date('2026-12-22T02:30:00Z')),'2026-12-21')
 assert.equal(attendanceDate(new Date('2026-07-01T03:30:00Z')),'2026-06-30')
})
test('save only changed records and never infer absence for unmarked athletes',()=>{
 const saved=statusMap([log('a','2026-12-21','PRESENT'),log('b','2026-12-21','LATE')])
 assert.deepEqual(attendanceChanges('2026-12-21',saved,saved),[])
 assert.deepEqual(attendanceChanges('2026-12-21',saved,{...saved,a:'ABSENT'}),[log('a','2026-12-21','ABSENT')])
 assert.deepEqual(attendanceChanges('2026-12-21',saved,{...saved,c:'PRESENT'}),[log('c','2026-12-21','PRESENT')])
})
test('filter by name and team without altering the original roster',()=>{
 assert.deepEqual(filterAttendanceAthletes(athletes,'Varsity','kelly').map(a=>a.id),['a'])
 assert.deepEqual(filterAttendanceAthletes(athletes,'All','').map(a=>a.id),['a','b','c'])
})
test('historical reporting counts present and late as attended; no records are not zero percent',()=>{
 const rows=buildAttendanceReport(athletes,[log('a','2026-12-20','PRESENT'),log('a','2026-12-21','LATE'),log('a','2026-12-22','ABSENT'),log('former','2026-12-20','PRESENT')])
 assert.equal(rows[0].rate,67)
 assert.equal(rows[0].records[0].attendance_date,'2026-12-22')
 assert.equal(rows[1].rate,null)
 assert.equal(rows[3].first_name,'Former')
 assert.equal(attendanceCounts([]).rate,null)
 assert.equal(attendanceCounts(['ABSENT']).rate,0)
})
