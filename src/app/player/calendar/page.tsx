'use client'
import {useEffect,useState} from 'react'
import {useRouter} from 'next/navigation'
import {supabase} from '@/lib/supabase'
import CalendarPreview from '../../admin/calendar/CalendarPreview'
export default function Page(){
 const router=useRouter()
 const [ready,setReady]=useState(false)
 const [error,setError]=useState('')
 useEffect(()=>{let active=true;(async()=>{const {data:{user}}=await supabase.auth.getUser();if(!user){if(active)router.replace('/login');return}const {data,error}=await supabase.from('profiles').select('role,approval_status').eq('id',user.id).single();if(error||data?.approval_status!=='approved'||!['player','athlete'].includes(data.role)){if(active)router.replace('/login');return}if(active)setReady(true)})().catch(()=>{if(active)setError('Unable to verify your account.')});return()=>{active=false}},[router])
 if(!ready)return <p role="status">{error||'Checking player access…'}</p>
 return <div><a href="/player/dashboard">← Player Dashboard</a><CalendarPreview editable={false}/></div>
}
