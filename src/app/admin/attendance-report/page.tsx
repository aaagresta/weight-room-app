import { redirect } from 'next/navigation'
export default function AttendanceReportRedirect(){ redirect('/admin/attendance?view=history') }
