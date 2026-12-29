'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import {upgradeAnnouncementSession,type SessionData} from './live-training'

type Scope = 'preview'|'production'
export type SessionRow = {scope:Scope;revision:number;payload:SessionData;updated_at:string}
export function sessionScope():Scope {
  // Unknown/developer hosts always use the isolated preview session.
  if(typeof window==='undefined')return 'preview'
  const host=window.location.hostname
  return host==='eaglestrength.vercel.app'||host==='weight-room-app.vercel.app'||host==='weight-room-app-aaron-agrestas-projects.vercel.app'||host==='weight-room-app-git-main-aaron-agrestas-projects.vercel.app'||process.env.NEXT_PUBLIC_VERCEL_ENV==='production'?'production':'preview'
}
export function useLiveTraining() {
  const [scope,setScope]=useState<Scope|null>(null)
  const [row,setRow]=useState<SessionRow|null>(null)
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState('')
  const [lastSync,setLastSync]=useState(0)
  const [now,setNow]=useState(0)
  const [saving,setSaving]=useState(false)
  const lastGoodRead=useRef(0),healthy=useRef(false)
  const offset=useRef(0), rowRef=useRef<SessionRow|null>(null), busy=useRef(false), reading=useRef(false), mounted=useRef(true)
  const serverNow=useCallback(()=>Date.now()+offset.current,[])
  const isFresh=useCallback(()=>healthy.current&&Date.now()-lastGoodRead.current<=6000,[])
  useEffect(()=>{mounted.current=true;setScope(sessionScope());return ()=>{mounted.current=false}},[])
  const accept=useCallback((value:SessionRow|null)=>{
    if(!mounted.current)return
    if(value&&(!rowRef.current||value.revision>=rowRef.current.revision)){
      const normalized={...value,payload:upgradeAnnouncementSession(value.payload)}
      rowRef.current=normalized;setRow(normalized)
    }
    else if(!value&&!rowRef.current)setRow(null)
  },[])
  const refresh=useCallback(async()=>{
    if(!scope||reading.current)return
    reading.current=true;const started=Date.now()
    try{
      const {data,error:readError}=await supabase.rpc('read_live_training_session',{p_scope:scope})
      if(readError)throw readError
      if(!data?.server_time)throw new Error('No server clock returned.')
      const end=Date.now(),server=Date.parse(String(data.server_time))
      if(!Number.isFinite(server)||end-started>5000)throw new Error('Clock synchronization is delayed.')
      offset.current=server-(started+end)/2
      if(!mounted.current)return
      healthy.current=true;lastGoodRead.current=end
      setNow(end+offset.current);setLastSync(end);setError('')
      accept(data.session as SessionRow|null)
    }catch(e){healthy.current=false;if(mounted.current)setError(e instanceof Error?e.message:String((e as {message?:string})?.message||e))}
    finally{reading.current=false;if(mounted.current)setLoading(false)}
  },[scope,accept])
  useEffect(()=>{
    if(!scope)return
    void refresh()
    const poll=window.setInterval(()=>void refresh(),1500)
    const ticker=window.setInterval(()=>setNow(serverNow()),150)
    // Phones suspend timers while locked or in the background. Reproject and
    // request the latest revision immediately when the coach returns.
    function wake(){if(document.visibilityState==='visible'){setNow(serverNow());void refresh()}}
    document.addEventListener('visibilitychange',wake);window.addEventListener('focus',wake)
    return()=>{clearInterval(poll);clearInterval(ticker);document.removeEventListener('visibilitychange',wake);window.removeEventListener('focus',wake)}
  },[scope,refresh,serverNow])
  const save=useCallback(async(payload:SessionData, expectedRevision:number|null)=>{
    if(!scope||busy.current)throw new Error('Another session update is in progress.')
    if((rowRef.current?.revision??null)!==expectedRevision)throw new Error('Session was changed by another coach. Review the latest state and try again.')
    busy.current=true;setSaving(true)
    try{
      const values={payload:upgradeAnnouncementSession(payload),updated_at:new Date(Date.now()+offset.current).toISOString()}
      const result=expectedRevision===null
        ? await supabase.from('live_training_sessions').insert({...values,scope,revision:1}).select('*').single()
        : await supabase.from('live_training_sessions').update({...values,revision:expectedRevision+1}).eq('scope',scope).eq('revision',expectedRevision).select('*').maybeSingle()
      if(result.error)throw new Error(result.error.message)
      if(!result.data)throw new Error('Session changed on another device. Refresh and try again.')
      accept(result.data as SessionRow)
      return result.data as SessionRow
    }catch(e){void refresh();throw e}
    finally{busy.current=false;if(mounted.current)setSaving(false)}
  },[scope,accept,refresh])
  return {scope,row,loading,error,saving,now,serverNow,isFresh,refresh,save,stale:!lastSync||!!error||Date.now()-lastSync>6000}
}
