'use client'

import React, { useState } from 'react'
import { supabase } from '../../../lib/supabase'
import { useRouter } from 'next/navigation'

export default function PlayerLogin() {

  const router = useRouter()

  const [email,setEmail] = useState('')
  const [password,setPassword] = useState('')
  const [message,setMessage] = useState('')

  async function login(e:any){
    e.preventDefault()

    const {error} = await supabase.auth.signInWithPassword({
      email,
      password
    })

    if(error){
      setMessage(error.message)
      return
    }

    router.push('/player/dashboard')
  }

  return(

    <div className="eagle-auth" style={{
      minHeight:'100vh',
      background:'#0c1f3a',
      color:'#fff',
      display:'flex',
      justifyContent:'center',
      alignItems:'center'
    }}>

      <form className="eagle-auth-card" onSubmit={login} style={{
        background:'#10233f',
        padding:30,
        borderRadius:10,
        width:'100%',maxWidth:440
      }}>

        <div className="eagle-auth-brand"><img src="/logo.png" alt="Valley Christian Eagles"/><strong>EAGLE STRENGTH</strong></div><h2>Player Login</h2>

        <input
        placeholder="Email"
        value={email}
        onChange={e=>setEmail(e.target.value)}
        style={input}
        />

        <input
        type="password"
        placeholder="Password"
        value={password}
        onChange={e=>setPassword(e.target.value)}
        style={input}
        />

        <button style={button}>
          Login
        </button>

        <p>{message}</p>

      </form>

    </div>

  )
}

const input = {
  width:'100%',
  padding:10,
  marginBottom:10,
  borderRadius:8,
  border:'1px solid #444',
  background:'#1c365b',
  color:'#fff'
}

const button = {
  width:'100%',
  padding:12,
  borderRadius:8,
  border:'none',
  background:'#eab83e',
  color:'#10233f',
  cursor:'pointer'
}

