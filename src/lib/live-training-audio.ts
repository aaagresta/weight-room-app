'use client'
import {useEffect,useRef,useState} from 'react'
import {cueSnapshot,phaseCue,type Cue,type CueSnapshot,type Projection} from './live-training'

// Short, original recognizable patterns. The pitch contour identifies what's
// coming next; no audio assets, external requests, or device-volume changes.
const patterns:Record<Cue,readonly number[]> = {
  work:[550,740,990],rotate:[760,760],rest:[740,520],exercise:[440,660,440],
  block:[440,660,880,660],hold:[520,520,520],done:[520,660,880,1040],start:[920]
}
export function useRoomSound(view:Projection|null,stale:boolean){
  const context=useRef<AudioContext|null>(null),nodes=useRef<OscillatorNode[]>([])
  const previous=useRef<CueSnapshot|null>(null),muted=useRef(true),mounted=useRef(false)
  const [enabled,setEnabled]=useState(false),[error,setError]=useState('')
  const [loading,setLoading]=useState(false)
  function stop(){
    for(const node of nodes.current){try{node.stop()}catch{}}
    nodes.current=[]
  }
  function play(cue:Cue){
    const ctx=context.current
    if(muted.current||!ctx||ctx.state!=='running')return
    stop()
    const notes=patterns[cue],start=ctx.currentTime+.015
    notes.forEach((frequency,i)=>{
      const osc=ctx.createOscillator(),gain=ctx.createGain(),at=start+i*.15
      osc.type='triangle';osc.frequency.value=frequency
      gain.gain.setValueAtTime(0,at)
      gain.gain.linearRampToValueAtTime(.13,at+.012)
      gain.gain.exponentialRampToValueAtTime(.001,at+.11)
      gain.gain.linearRampToValueAtTime(0,at+.135)
      osc.connect(gain);gain.connect(ctx.destination)
      osc.onended=()=>{osc.disconnect();gain.disconnect();nodes.current=nodes.current.filter(n=>n!==osc)}
      nodes.current.push(osc);osc.start(at);osc.stop(at+.14)
    })
  }
  async function enable(){
    setLoading(true);setError('')
    try{
      // Web Audio must be unlocked by a real user gesture on the TV/browser.
      if(!context.current){
        const AudioCtor=window.AudioContext||(window as unknown as {webkitAudioContext?:typeof AudioContext}).webkitAudioContext
        if(!AudioCtor)throw new Error('Audio is not supported by this browser.')
        const ctx=new AudioCtor();context.current=ctx
        ctx.onstatechange=()=>{
          if(ctx.state!=='running'&&mounted.current){muted.current=true;setEnabled(false);stop()}
        }
      }
      await context.current.resume()
      if(!mounted.current)return
      if(context.current.state!=='running')throw new Error('Audio is blocked. Try enabling it again.')
      muted.current=false;setEnabled(true);play('rotate')
    }catch(e){
      muted.current=true;setEnabled(false);setError(e instanceof Error?e.message:'Sound could not be enabled.')
    }finally{if(mounted.current)setLoading(false)}
  }
  function mute(){muted.current=true;stop();setEnabled(false);setError('')}
  useEffect(()=>{
    mounted.current=true
    return()=>{mounted.current=false;muted.current=true;stop();const ctx=context.current;context.current=null;if(ctx&&ctx.state!=='closed'){ctx.onstatechange=null;void ctx.close().catch(()=>{})}}
  },[])
  useEffect(()=>{
    if(!view||stale){previous.current=null;stop();return}
    const current=cueSnapshot(view),last=previous.current
    previous.current=current
    if(last?.running&&!current.running&&last.index===current.index)stop()
    const cue=phaseCue(last,current)
    if(cue)play(cue)
  },[view,stale])
  return {enabled,loading,error,enable,mute,test:()=>play('rotate')}
}
