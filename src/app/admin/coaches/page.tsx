'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import Image from 'next/image'
import { supabase } from '../../../lib/supabase'

type CoachRow = {
  id: string
  profile_id: string
  full_name: string | null
  age: number | null
  coaching_position: string | null
  profile_image_path: string | null
  created_at?: string
}

type ProfileRow = {
  id: string
  email: string | null
  full_name: string | null
  role: string | null
  approval_status: string | null
}

type CoachWithProfile = {
  id: string
  profile_id: string
  full_name: string | null
  age: number | null
  coaching_position: string | null
  profile_image_path: string | null
  email: string | null
}

export default function CoachesPage() {
  const router = useRouter()

  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState('')
  const [search, setSearch] = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [creating, setCreating] = useState(false)
  const [success, setSuccess] = useState('')
  const [createName, setCreateName] = useState('')
  const [createEmail, setCreateEmail] = useState('')
  const [createPosition, setCreatePosition] = useState('')
  const [createPassword, setCreatePassword] = useState('')
  const [coaches, setCoaches] = useState<CoachWithProfile[]>([])
  const [coachImageUrls, setCoachImageUrls] = useState<Record<string, string>>({})

  useEffect(() => {
    loadCoaches()
  }, [])

  async function loadCoaches() {
    setLoading(true)
    setMessage('')

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser()

    if (userError || !user) {
      router.push('/login')
      return
    }

    const { data: myProfile, error: myProfileError } = await supabase
      .from('profiles')
      .select('role, approval_status')
      .eq('id', user.id)
      .single()

    if (myProfileError || !myProfile) {
      router.push('/login')
      return
    }

    if (myProfile.role !== 'admin' || myProfile.approval_status !== 'approved') {
      router.push('/admin')
      return
    }

    const [profilesResult, coachesResult] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, email, full_name, role, approval_status')
        .eq('role', 'admin')
        .eq('approval_status', 'approved')
        .order('full_name', { ascending: true }),

      supabase
        .from('coaches')
        .select('id, profile_id, full_name, age, coaching_position, profile_image_path, created_at'),
    ])

    if (profilesResult.error) {
      setMessage(`Could not load admin profiles: ${profilesResult.error.message}`)
      setLoading(false)
      return
    }

    if (coachesResult.error) {
      setMessage(`Could not load coach records: ${coachesResult.error.message}`)
      setLoading(false)
      return
    }

    const profiles = (profilesResult.data as ProfileRow[]) || []
    const coachRows = (coachesResult.data as CoachRow[]) || []

    const coachMap = new Map<string, CoachRow>()
    coachRows.forEach((coach) => {
      coachMap.set(coach.profile_id, coach)
    })

    const merged: CoachWithProfile[] = profiles.map((profile) => {
      const coach = coachMap.get(profile.id)

      return {
        id: coach?.id || profile.id,
        profile_id: profile.id,
        full_name:
          (coach?.full_name && coach.full_name.trim()) ||
          (profile.full_name && profile.full_name.trim()) ||
          'Unnamed Coach',
        age: coach?.age ?? null,
        coaching_position: coach?.coaching_position ?? null,
        profile_image_path: coach?.profile_image_path ?? null,
        email: (profile.email && profile.email.trim()) || null,
      }
    })

    setCoaches(merged)
    await loadCoachImages(merged)
    setLoading(false)
    return merged
  }

  async function createCoach(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (creating) return

    setCreating(true)
    setMessage('')
    setSuccess('')

    try {
      const { data, error } = await supabase.functions.invoke('create-coach-account', {
        body: {
          fullName: createName.trim(),
          email: createEmail.trim().toLowerCase(),
          coachingPosition: createPosition.trim(),
          password: createPassword,
        },
      })

      if (error) {
        let errorMessage = 'Could not create the coach account. Please try again.'
        if (error.context instanceof Response) {
          const result = await error.context.json().catch(() => null)
          if (typeof result?.error === 'string') errorMessage = result.error
        }
        setMessage(errorMessage)
        return
      }

      if (!data?.ok) {
        setMessage('Account creation could not be confirmed. Refresh the coach list before retrying.')
        return
      }

      const newCoach = createName.trim()
      setCreateName('')
      setCreateEmail('')
      setCreatePosition('')
      setCreatePassword('')
      setShowCreate(false)
      setSearch('')
      const refreshed = await loadCoaches()
      if (typeof data.profileId !== 'string' || !refreshed?.some((coach) => coach.profile_id === data.profileId)) {
        setMessage(`${newCoach}'s login was created, but the refreshed coach list could not be verified. Refresh the page before trying again.`)
        return
      }
      setSuccess(`${newCoach}'s coach account is ready. Share the sign-in details securely.`)
    } catch {
      setMessage('Account creation could not be confirmed. Refresh the coach list before retrying.')
    } finally {
      setCreating(false)
    }
  }

  async function loadCoachImages(coachRows: CoachWithProfile[]) {
    const nextUrls: Record<string, string> = {}

    for (const coach of coachRows) {
      if (!coach.profile_image_path) continue

      const { data, error } = await supabase.storage
        .from('coach-photos')
        .createSignedUrl(coach.profile_image_path, 60 * 60)

      if (!error && data?.signedUrl) {
        nextUrls[coach.profile_id] = data.signedUrl
      }
    }

    setCoachImageUrls(nextUrls)
  }

  const filteredCoaches = useMemo(() => {
    const searchText = search.trim().toLowerCase()

    return coaches.filter((coach) => {
      if (!searchText) return true

      const fullName = (coach.full_name || '').toLowerCase()
      const email = (coach.email || '').toLowerCase()
      const position = (coach.coaching_position || '').toLowerCase()

      return (
        fullName.includes(searchText) ||
        email.includes(searchText) ||
        position.includes(searchText)
      )
    })
  }, [coaches, search])

  return (
    <div className="eagle-legacy-page" style={pageStyle}>
      <div className="eagle-legacy-header" style={headerStyle}>
        <div>
          <h1 style={{ margin: '0 0 8px 0' }}>Coaches</h1>
          <p style={{ color: '#536278', margin: 0 }}>
            Manage coaching staff and their login accounts.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          
          <button
            type="button"
            disabled={loading || creating}
            aria-expanded={showCreate}
            onClick={() => {
              setShowCreate((open) => !open)
              setCreatePassword('')
              setMessage('')
              setSuccess('')
            }}
            style={primaryButtonStyle}
          >
            {showCreate ? 'Cancel' : '+ Add Coach'}
          </button>
        </div>
      </div>

      {message && <div role="alert" style={messageStyle}>{message}</div>}
      {success && <div role="status" style={{ ...messageStyle, color: '#166534' }}>{success}</div>}

      {showCreate && (
        <form onSubmit={createCoach} style={panelStyle}>
          <h2 style={{ margin: '0 0 6px', fontSize: 20 }}>New Coach Account</h2>
          <p style={{ color: '#536278', margin: '0 0 16px', fontSize: 14 }}>
            Coaches receive full admin access under the current staff permission model.
          </p>
          <div style={formGridStyle}>
            <div>
              <label htmlFor="coach-name" style={labelStyle}>Full name</label>
              <input id="coach-name" required maxLength={120} value={createName}
                onChange={(e) => setCreateName(e.target.value)} style={formInputStyle}
                autoComplete="off" disabled={creating} />
            </div>
            <div>
              <label htmlFor="coach-email" style={labelStyle}>Email</label>
              <input id="coach-email" required type="email" maxLength={254} value={createEmail}
                onChange={(e) => setCreateEmail(e.target.value)} style={formInputStyle}
                autoComplete="off" disabled={creating} />
            </div>
            <div>
              <label htmlFor="coach-position" style={labelStyle}>Coaching position (optional)</label>
              <input id="coach-position" maxLength={120} value={createPosition}
                onChange={(e) => setCreatePosition(e.target.value)} style={formInputStyle}
                placeholder="e.g. Offensive Line" disabled={creating} />
            </div>
            <div>
              <label htmlFor="coach-password" style={labelStyle}>Starting password</label>
              <input id="coach-password" type="password" required minLength={12} maxLength={72}
                autoComplete="new-password" value={createPassword}
                onChange={(e) => setCreatePassword(e.target.value)} style={formInputStyle}
                disabled={creating} />
              <div style={{ ...smallTextStyle, marginTop: 6 }}>At least 12 characters. Share it privately.</div>
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 16 }}>
            <button type="submit" disabled={creating} style={primaryButtonStyle}>
              {creating ? 'Creating account…' : 'Create Coach Account'}
            </button>
          </div>
        </form>
      )}

      <div style={panelStyle}>
        <label style={labelStyle}>Search Coaches</label>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name, email, or position"
          style={inputStyle}
        />
      </div>

      {loading && <p>Loading coaches...</p>}

      {!loading && filteredCoaches.length === 0 && (
        <div style={panelStyle}>
          <p style={{ margin: 0, color: '#536278' }}>No coaches found.</p>
        </div>
      )}

      {!loading && filteredCoaches.length > 0 && (
        <div style={gridStyle}>
          {filteredCoaches.map((coach) => {
            const imageUrl = coachImageUrls[coach.profile_id]

            return (
              <div
                key={coach.profile_id}
                style={coachCardStyle}
                onClick={() => router.push(`/admin/coaches/${coach.profile_id}`)}
              >
                <div style={avatarWrapStyle}>
                  {imageUrl ? (
                    <Image
                      src={imageUrl}
                      alt="Coach profile photo"
                      width={72}
                      height={72}
                      style={{ borderRadius: 999, objectFit: 'cover' }}
                      unoptimized
                    />
                  ) : (
                    <div style={avatarStyle}>
                      {(coach.full_name || 'C').charAt(0).toUpperCase()}
                    </div>
                  )}
                </div>

                <div>
                  <div style={{ fontWeight: 800, fontSize: 18, marginBottom: 6 }}>
                    {coach.full_name || 'Unnamed Coach'}
                  </div>

                  <div style={smallTextStyle}>
                    {coach.email || 'No email'}
                  </div>

                  <div style={{ marginTop: 10 }}>
                    <div style={metaLabelStyle}>Age</div>
                    <div>{coach.age ?? '—'}</div>
                  </div>

                  <div style={{ marginTop: 10 }}>
                    <div style={metaLabelStyle}>Position</div>
                    <div>{coach.coaching_position || '—'}</div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

const pageStyle: React.CSSProperties = {
  padding: 24,
  backgroundColor: '#f3f5f8',
  minHeight: 'auto',
  color: '#14233c',
}

const headerStyle: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: 16,
  flexWrap: 'wrap',
  marginBottom: 20,
}

const panelStyle: React.CSSProperties = {
  border: '1px solid #dbe1e9',
  borderRadius: 12,
  padding: 16,
  marginBottom: 20,
  backgroundColor: '#ffffff',
}

const messageStyle: React.CSSProperties = {
  marginBottom: 16,
  padding: 12,
  borderRadius: 10,
  backgroundColor: '#ffffff',
  border: '1px solid #dbe1e9',
  color: '#991b1b',
}

const labelStyle: React.CSSProperties = {
  display: 'block',
  marginBottom: 6,
  color: '#536278',
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  maxWidth: 420,
  padding: 12,
  borderRadius: 10,
  border: '1px solid #dbe1e9',
  backgroundColor: '#f8fafc',
  color: '#14233c',
}

const navLinkStyle: React.CSSProperties = {
  padding: '10px 14px',
  borderRadius: 10,
  border: '1px solid #dbe1e9',
  backgroundColor: '#ffffff',
  color: '#14233c',
  textDecoration: 'none',
}

const gridStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))',
  gap: 14,
}

const coachCardStyle: React.CSSProperties = {
  border: '1px solid #dbe1e9',
  borderRadius: 14,
  padding: 16,
  backgroundColor: '#f8fafc',
  display: 'grid',
  gridTemplateColumns: '72px 1fr',
  gap: 14,
  alignItems: 'start',
  cursor: 'pointer',
}

const avatarWrapStyle: React.CSSProperties = {
  width: 72,
  height: 72,
  borderRadius: 999,
  overflow: 'hidden',
  backgroundColor: '#10233f',
  border: '1px solid #dbe1e9',
}

const avatarStyle: React.CSSProperties = {
  width: 72,
  height: 72,
  borderRadius: 999,
  backgroundColor: '#10233f',
  color:'#ffffff',
  border: '1px solid #dbe1e9',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  fontSize: 28,
  fontWeight: 900,
}

const smallTextStyle: React.CSSProperties = {
  color: '#536278',
  fontSize: 14,
}

const metaLabelStyle: React.CSSProperties = {
  color: '#536278',
  fontSize: 12,
  marginBottom: 4,
}

const primaryButtonStyle: React.CSSProperties = {
  ...navLinkStyle,
  backgroundColor: '#eab83e',
  color:'#10233f',
  border: '1px solid #d6a62c',
  fontWeight: 700,
  cursor: 'pointer',
}

const formGridStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 250px), 1fr))',
  gap: 14,
}

const formInputStyle: React.CSSProperties = {
  ...inputStyle,
  maxWidth: 'none',
  boxSizing: 'border-box',
}

