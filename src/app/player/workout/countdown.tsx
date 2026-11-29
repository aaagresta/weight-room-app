'use client'

import { useEffect, useState } from 'react'

export function Countdown({ seconds, disabled, onElapsed }: {
  seconds: number
  disabled: boolean
  onElapsed: (seconds: number) => void
}) {
  const [deadline, setDeadline] = useState<number | null>(null)
  const [remaining, setRemaining] = useState(seconds)

  useEffect(() => {
    if (deadline === null) return
    const interval = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
      setRemaining(left)
      if (left === 0) {
        setDeadline(null)
        onElapsed(seconds)
      }
    }, 100)
    return () => window.clearInterval(interval)
  }, [deadline, onElapsed, seconds])

  return <div>
    <output aria-label="Time remaining">{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}</output>
    {' '}
    {deadline === null
      ? <button type="button" disabled={disabled || seconds <= 0} onClick={() => {
        setRemaining(seconds)
        setDeadline(Date.now() + seconds * 1000)
      }}>Start timer</button>
      : <button type="button" onClick={() => {
        setDeadline(null)
        setRemaining(seconds)
      }}>Reset timer</button>}
  </div>
}
