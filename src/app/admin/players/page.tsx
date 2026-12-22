'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '../../../lib/supabase'

type Athlete = {
  id: string
  first_name: string
  last_name: string
  grad_year: number | null
  positions: string[] | null
  team_level: string | null
  tags: string[] | null
  height: string | null
  weight: number | null
  forty_yard_dash: number | null
  pro_shuttle: number | null
}

function formatTime(value: number | null) {
  if (value === null || value === undefined) return '—'
  return Number(value).toFixed(2)
}

export default function PlayersPage() {
  const router = useRouter()

  const [players, setPlayers] = useState<Athlete[]>([])
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [search, setSearch] = useState('')
  const [teamFilter, setTeamFilter] = useState('All')
  const [yearFilter,setYearFilter]=useState('All')
  const [positionFilter,setPositionFilter]=useState('All')
  const [sort,setSort]=useState('name')
  const [showAdd,setShowAdd]=useState(false)
  const [busyEdit,setBusyEdit]=useState(false)

  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [gradYear, setGradYear] = useState('')
  const [positions, setPositions] = useState('')
  const [teamLevel, setTeamLevel] = useState('')
  const [tags, setTags] = useState('')
  const [height, setHeight] = useState('')
  const [weight, setWeight] = useState('')
  const [fortyYardDash, setFortyYardDash] = useState('')
  const [proShuttle, setProShuttle] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveMessage, setSaveMessage] = useState('')

  const [editingPlayerId, setEditingPlayerId] = useState<string | null>(null)
  const [editFirstName, setEditFirstName] = useState('')
  const [editLastName, setEditLastName] = useState('')
  const [editGradYear, setEditGradYear] = useState('')
  const [editPositions, setEditPositions] = useState('')
  const [editTeamLevel, setEditTeamLevel] = useState('')
  const [editTags, setEditTags] = useState('')
  const [editHeight, setEditHeight] = useState('')
  const [editWeight, setEditWeight] = useState('')
  const [editFortyYardDash, setEditFortyYardDash] = useState('')
  const [editProShuttle, setEditProShuttle] = useState('')
  const [editMessage, setEditMessage] = useState('')

  useEffect(() => {
    loadData()
  }, [])

  async function loadData() {
    setLoading(true)
    setErrorMessage('')

    const playersResult = await
      supabase
        .from('athletes')
        .select(
          'id, first_name, last_name, grad_year, positions, team_level, tags, height, weight, forty_yard_dash, pro_shuttle'
        )
        .order('last_name', { ascending: true })

    if (playersResult.error) {
      console.error(playersResult.error)
      setErrorMessage(playersResult.error.message)
      setPlayers([])
    } else {
      setPlayers(playersResult.data || [])
    }

    setLoading(false)
  }

  async function handleAddPlayer(e: React.FormEvent) {
    e.preventDefault()
    setSaveMessage('')

    if (!firstName.trim() || !lastName.trim()) {
      setSaveMessage('First name and last name are required.')
      return
    }

    if(saving)return
    setSaving(true)

    const parsedPositions = positions
      .split(',')
      .map((p) => p.trim())
      .filter((p) => p !== '')

    const parsedTags = tags
      .split(',')
      .map((t) => t.trim())
      .filter((t) => t !== '')

    const parsedGradYear = gradYear.trim() ? Number(gradYear) : null
    const parsedWeight = weight.trim() ? Number(weight) : null
    const parsedForty = fortyYardDash.trim() ? Number(fortyYardDash) : null
    const parsedShuttle = proShuttle.trim() ? Number(proShuttle) : null

    const { error } = await supabase.from('athletes').insert([
      {
        org_id: '11111111-1111-1111-1111-111111111111',
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        grad_year: parsedGradYear,
        positions: parsedPositions,
        team_level: teamLevel.trim() || null,
        tags: parsedTags,
        height: height.trim() || null,
        weight: parsedWeight,
        forty_yard_dash: parsedForty,
        pro_shuttle: parsedShuttle,
      },
    ])

    if (error) {
      console.error(error)
      setSaveMessage(`Error: ${error.message}`)
    } else {
      setSaveMessage('Player added successfully.')
      setFirstName('')
      setLastName('')
      setGradYear('')
      setPositions('')
      setTeamLevel('')
      setTags('')
      setHeight('')
      setWeight('')
      setFortyYardDash('')
      setProShuttle('')
      await loadData()
      setShowAdd(false)
    }

    setSaving(false)
  }

  function startEditPlayer(player: Athlete) {
    setEditingPlayerId(player.id)
    setEditFirstName(player.first_name || '')
    setEditLastName(player.last_name || '')
    setEditGradYear(player.grad_year ? String(player.grad_year) : '')
    setEditPositions(player.positions?.join(', ') || '')
    setEditTeamLevel(player.team_level || '')
    setEditTags(player.tags?.join(', ') || '')
    setEditHeight(player.height || '')
    setEditWeight(player.weight !== null && player.weight !== undefined ? String(player.weight) : '')
    setEditFortyYardDash(
      player.forty_yard_dash !== null && player.forty_yard_dash !== undefined
        ? String(player.forty_yard_dash)
        : ''
    )
    setEditProShuttle(
      player.pro_shuttle !== null && player.pro_shuttle !== undefined
        ? String(player.pro_shuttle)
        : ''
    )
    setEditMessage('')
    setShowAdd(false)
    window.scrollTo({top:0,behavior:'smooth'})
  }

  function cancelEditPlayer() {
    setEditingPlayerId(null)
    setEditFirstName('')
    setEditLastName('')
    setEditGradYear('')
    setEditPositions('')
    setEditTeamLevel('')
    setEditTags('')
    setEditHeight('')
    setEditWeight('')
    setEditFortyYardDash('')
    setEditProShuttle('')
    setEditMessage('')
  }

  async function handleUpdatePlayer(playerId: string) {
    setEditMessage('')

    if (!editFirstName.trim() || !editLastName.trim()) {
      setEditMessage('First name and last name are required.')
      return
    }

    const parsedPositions = editPositions
      .split(',')
      .map((p) => p.trim())
      .filter((p) => p !== '')

    const parsedTags = editTags
      .split(',')
      .map((t) => t.trim())
      .filter((t) => t !== '')

    const parsedGradYear = editGradYear.trim() ? Number(editGradYear) : null
    const parsedWeight = editWeight.trim() ? Number(editWeight) : null
    const parsedForty = editFortyYardDash.trim() ? Number(editFortyYardDash) : null
    const parsedShuttle = editProShuttle.trim() ? Number(editProShuttle) : null

    if(busyEdit)return
    setBusyEdit(true)
    const { error } = await supabase
      .from('athletes')
      .update({
        first_name: editFirstName.trim(),
        last_name: editLastName.trim(),
        grad_year: parsedGradYear,
        positions: parsedPositions,
        team_level: editTeamLevel.trim() || null,
        tags: parsedTags,
        height: editHeight.trim() || null,
        weight: parsedWeight,
        forty_yard_dash: parsedForty,
        pro_shuttle: parsedShuttle,
      })
      .eq('id', playerId)

    if (error) {
      console.error(error)
      setEditMessage(`Error: ${error.message}`)
    } else {
      await loadData()
      cancelEditPlayer()
    }
    setBusyEdit(false)
  }

  async function handleDeletePlayer(playerId: string, playerName: string) {
    const confirmed = window.confirm(`Permanently delete ${playerName}? Related player history may also be deleted. This cannot be undone.`)
    if (!confirmed) return

    const { error } = await supabase.from('athletes').delete().eq('id', playerId)

    if (error) {
      console.error(error)
      alert(`Error deleting player: ${error.message}`)
    } else {
      await loadData()
    }
  }

  function openPlayerProfile(athleteId: string) {
    router.push(`/admin/players/${athleteId}`)
  }

  const filteredPlayers = useMemo(() => {
    return players.filter((player) => {
      const fullName = `${player.first_name ?? ''} ${player.last_name ?? ''}`.toLowerCase()
      const positionsText = Array.isArray(player.positions)
        ? player.positions.join(' ').toLowerCase()
        : ''
      const team = (player.team_level ?? '').trim()
      const searchText = search.trim().toLowerCase()

      const matchesSearch =
        searchText === '' ||
        fullName.includes(searchText) ||
        positionsText.includes(searchText) || (player.tags||[]).join(' ').toLowerCase().includes(searchText)

      const matchesTeam =
        teamFilter === 'All' ||
        team.toLowerCase() === teamFilter.toLowerCase()

      return matchesSearch && matchesTeam && (yearFilter==='All'||String(player.grad_year)===yearFilter) && (positionFilter==='All'||(player.positions||[]).includes(positionFilter))
    }).sort((a,b)=>sort==='year'?(a.grad_year??9999)-(b.grad_year??9999)||a.last_name.localeCompare(b.last_name):a.last_name.localeCompare(b.last_name)||a.first_name.localeCompare(b.first_name))
  }, [players, search, teamFilter,yearFilter,positionFilter,sort])

  const teamOptions = Array.from(
    new Set(
      players
        .map((p) => (p.team_level ?? '').trim())
        .filter((value) => value !== '')
    )
  )

  const varsityCount = players.filter((p) => (p.team_level || '').toLowerCase() === 'varsity').length
  const jvCount = players.filter((p) => (p.team_level || '').toLowerCase() === 'jv').length
  const freshmanCount = players.filter((p) => (p.team_level || '').toLowerCase() === 'freshman').length

  const years=Array.from(new Set(players.flatMap(p=>p.grad_year==null?[]:[p.grad_year]))).sort((a,b)=>a-b)
  const positionsList=Array.from(new Set(players.flatMap(p=>p.positions||[]))).sort()
  const fields=editingPlayerId?[
    ['First name',editFirstName,setEditFirstName,'text'],['Last name',editLastName,setEditLastName,'text'],['Graduation year',editGradYear,setEditGradYear,'number'],['Team',editTeamLevel,setEditTeamLevel,'text'],['Height',editHeight,setEditHeight,'text'],['Weight (lbs)',editWeight,setEditWeight,'number'],['40-yard dash (sec)',editFortyYardDash,setEditFortyYardDash,'number'],['Pro shuttle (sec)',editProShuttle,setEditProShuttle,'number'],['Positions (comma separated)',editPositions,setEditPositions,'text'],['Tags (comma separated)',editTags,setEditTags,'text']
  ] as const:[
    ['First name',firstName,setFirstName,'text'],['Last name',lastName,setLastName,'text'],['Graduation year',gradYear,setGradYear,'number'],['Team',teamLevel,setTeamLevel,'text'],['Height',height,setHeight,'text'],['Weight (lbs)',weight,setWeight,'number'],['40-yard dash (sec)',fortyYardDash,setFortyYardDash,'number'],['Pro shuttle (sec)',proShuttle,setProShuttle,'number'],['Positions (comma separated)',positions,setPositions,'text'],['Tags (comma separated)',tags,setTags,'text']
  ] as const
  return <main className="rm">
    <header className="rm-hero"><div><small>VALLEY CHRISTIAN • ATHLETE MANAGEMENT</small><h1>Player Roster</h1><p>Manage athletes and testing results.</p></div><button className="rm-gold" onClick={()=>{cancelEditPlayer();setShowAdd(v=>!v)}}>{showAdd?'Close form':'+ Add player'}</button></header>
    {errorMessage&&<p role="alert" className="rm-error">Data warning: {errorMessage}</p>}
    {saveMessage&&<p role="status">{saveMessage}</p>}
    <div className="rm-stats">{[['Total players',players.length],['Varsity',varsityCount],['JV',jvCount],['Freshman',freshmanCount]].map(([l,v])=><div key={l}><small>{l}</small><strong>{v}</strong></div>)}</div>
    {(showAdd||editingPlayerId)&&<section className="rm-panel"><h2>{editingPlayerId?'Edit player':'Add player'}</h2><form onSubmit={e=>{e.preventDefault();if(editingPlayerId)void handleUpdatePlayer(editingPlayerId);else void handleAddPlayer(e)}}><div className="rm-form">{fields.map(([label,value,set,type])=><label key={label}>{label}<input type={type} step={type==='number'?(label==='Graduation year'?'1':'any'):undefined} min={type==='number'?0:undefined} required={label==='First name'||label==='Last name'} value={value} onChange={e=>set(e.target.value)}/></label>)}</div><button className="rm-gold" disabled={saving||busyEdit} type="submit">{saving||busyEdit?'Saving…':'Save player'}</button> <button type="button" onClick={()=>{cancelEditPlayer();setShowAdd(false)}}>Cancel</button>{editMessage&&<p role="status">{editMessage}</p>}</form></section>}
    <section className="rm-panel"><div className="rm-toolbar"><label>Search<input placeholder="Name, position or tag" value={search} onChange={e=>setSearch(e.target.value)}/></label><label>Team<select value={teamFilter} onChange={e=>setTeamFilter(e.target.value)}><option value="All">All teams</option>{teamOptions.map(t=><option key={t}>{t}</option>)}</select></label><label>Graduation year<select value={yearFilter} onChange={e=>setYearFilter(e.target.value)}><option value="All">All years</option>{years.map(y=><option key={y} value={y}>{y}</option>)}</select></label><label>Position<select value={positionFilter} onChange={e=>setPositionFilter(e.target.value)}><option value="All">All positions</option>{positionsList.map(p=><option key={p}>{p}</option>)}</select></label><label>Sort by<select value={sort} onChange={e=>setSort(e.target.value)}><option value="name">Last name</option><option value="year">Graduation year</option></select></label><button onClick={()=>{setSearch('');setTeamFilter('All');setYearFilter('All');setPositionFilter('All');setSort('name')}}>Reset</button><button onClick={loadData}>Refresh</button></div>
    <div className="rm-title"><h2>Roster</h2><small>{filteredPlayers.length} of {players.length} players</small></div>
    {loading?<p>Loading players…</p>:!filteredPlayers.length?<p>No matching players.</p>:<div className="rm-scroll"><table><thead><tr>{['Athlete','Team','Class','Positions','Height / weight','40 / shuttle','Actions'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{filteredPlayers.map(p=>{return <tr key={p.id}><td><button className="rm-name" onClick={()=>openPlayerProfile(p.id)}>{p.first_name} {p.last_name}</button>{!!p.tags?.length&&<small>{p.tags.join(', ')}</small>}</td><td>{p.team_level||'—'}</td><td>{p.grad_year??'—'}</td><td>{p.positions?.join(', ')||'—'}</td><td>{p.height||'—'} / {p.weight==null?'—':p.weight+' lbs'}</td><td>{formatTime(p.forty_yard_dash)} / {formatTime(p.pro_shuttle)}</td><td><div className="rm-actions"><button onClick={()=>openPlayerProfile(p.id)}>Profile</button><button onClick={()=>startEditPlayer(p)}>Edit</button><button className="rm-danger" onClick={()=>void handleDeletePlayer(p.id,p.first_name+' '+p.last_name)}>Delete</button></div></td></tr>})}</tbody></table></div>}</section>
    <style jsx global>{`
      .rm{background:#f3f5f8;color:#14233c;padding:clamp(10px,2vw,24px);border-radius:10px;font-family:Arial,sans-serif;font-size:13px}.rm *{box-sizing:border-box}.rm-hero{background:#10233f;border-bottom:3px solid #eab83e;color:white;border-radius:8px;padding:18px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}.rm-hero small{font-size:10px;letter-spacing:1px;color:#eab83e;font-weight:800}.rm h1{font-size:26px;margin:5px 0}.rm h2{font-size:17px;margin:0 0 10px}.rm-hero p{margin:3px 0;color:#dbe5f0}.rm button{background:white;color:#10233f;border:1px solid #cbd5e1;border-radius:5px;font:inherit;font-weight:700;padding:7px 10px;cursor:pointer}.rm button:disabled{opacity:.5}.rm button.rm-gold{background:#eab83e;border-color:#d6a62c}.rm-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(100px,1fr));gap:8px;margin:12px 0}.rm-stats>div,.rm-panel{background:white;border:1px solid #dbe1e9;border-radius:8px;padding:12px}.rm-stats small,.rm td small{display:block;color:#536278;font-size:11px}.rm-stats strong{display:block;font-size:22px;margin-top:4px}.rm-panel{margin-bottom:12px}.rm-toolbar,.rm-form{display:flex;gap:8px;flex-wrap:wrap;align-items:end;margin-bottom:12px}.rm label{font-size:11px;font-weight:700;flex:1 1 125px;display:block}.rm-form label{flex-basis:180px}.rm input,.rm select{display:block;width:100%;min-width:0;padding:7px;background:white;color:#14233c;border:1px solid #cbd5e1;border-radius:5px;font:inherit;margin-top:4px}.rm-title,.rm-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap}.rm-title h2{margin:0}.rm-title a{margin-left:auto;color:#164e96;font-weight:700}.rm-scroll{overflow-x:auto;margin-top:8px}.rm table{border-collapse:collapse;width:100%;font-size:12px;min-width:760px}.rm th{text-align:left;background:#10233f;color:white;padding:9px;white-space:nowrap}.rm td{padding:8px;border-bottom:1px solid #e2e8f0;vertical-align:middle}.rm tbody tr:nth-child(even){background:#f8fafc}.rm td select{font-size:11px;margin:0}.rm .rm-name{border:0;background:none;color:#164e96;padding:0;text-align:left;font-size:13px}.rm-actions button{padding:5px 7px;font-size:11px}.rm .rm-danger,.rm-error{color:#991b1b}.rm :focus-visible{outline:2px solid #b88b13;outline-offset:2px}
    `}</style>
  </main>
}

