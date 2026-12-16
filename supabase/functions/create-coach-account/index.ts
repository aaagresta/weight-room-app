import { createClient } from 'npm:@supabase/supabase-js@2.99.0'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405)

  try {
    const token = req.headers.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1]
    if (!token) return json({ error: 'Please sign in again.' }, 401)

    const url = Deno.env.get('SUPABASE_URL')
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    if (!url || !serviceKey) return json({ error: 'Account service is unavailable.' }, 503)

    const admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })

    // Authenticate the actual caller, not a user ID or role supplied by the browser.
    const { data: { user }, error: userError } = await admin.auth.getUser(token)
    if (userError || !user) return json({ error: 'Please sign in again.' }, 401)

    const { data: profile, error: profileError } = await admin.from('profiles')
      .select('role, approval_status').eq('id', user.id).maybeSingle()
    if (profileError) return json({ error: 'Could not verify staff access.' }, 503)
    if (profile?.role !== 'admin' || profile.approval_status !== 'approved') {
      return json({ error: 'Only approved admins may create coach accounts.' }, 403)
    }

    const body = await req.json().catch(() => null)
    const fullName = typeof body?.fullName === 'string' ? body.fullName.trim() : ''
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
    const position = typeof body?.coachingPosition === 'string' ? body.coachingPosition.trim() : ''
    const password = typeof body?.password === 'string' ? body.password : ''
    if (!fullName || fullName.length > 120 || position.length > 120) {
      return json({ error: 'Enter a valid name and coaching position (up to 120 characters).' }, 400)
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      return json({ error: 'Enter a valid email address.' }, 400)
    }
    if (password.length < 12 || new TextEncoder().encode(password).length > 72) {
      return json({ error: 'Starting password must be at least 12 characters and no more than 72 bytes.' }, 400)
    }

    // app_metadata can only be assigned by trusted Auth admin APIs.
    // The durable marker identifies the intended coach if provisioning needs repair.
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      app_metadata: {
        eagle_strength_coach_provision: {
          created_by: user.id,
          full_name: fullName,
          coaching_position: position || null,
        },
      },
    })

    if (error) {
      if (error.code === 'email_exists' || error.code === 'user_already_exists') {
        return json({ error: 'An account already uses this email. Use Account Approvals or the existing account.' }, 409)
      }
      if (error.code === 'weak_password') return json({ error: 'Choose a stronger starting password.' }, 400)
      console.error('Coach creation failed:', error.code ?? error.status)
      return json({ error: 'Account creation failed. No existing account was modified.' }, 500)
    }
    if (!data.user) return json({ error: 'Account creation could not be confirmed.' }, 500)

    // Mark a new pending profile as a coach request before finalization. If the
    // second step fails, the approval page will not mistake it for a player.
    const { error: stageError } = await admin.from('profiles').update({
      full_name: fullName, email, requested_role: 'coach',
    }).eq('id', data.user.id).eq('role', 'player').eq('approval_status', 'pending').is('athlete_id', null)
    if (stageError) console.error('Could not stage pending coach request:', stageError.code)

    // Auth creation is complete. Explicitly save both app records in one
    // transaction rather than assuming Auth inserts metadata in one step.
    const { data: finalizedId, error: finalizeError } = await admin.rpc('finalize_eagle_strength_coach', {
      p_user_id: data.user.id,
      p_creator_id: user.id,
      p_full_name: fullName,
      p_email: email,
      p_coaching_position: position || null,
    })
    if (finalizeError || finalizedId !== data.user.id) {
      console.error('Coach profile finalization failed:', finalizeError?.code ?? 'missing result')
      // Do not delete a login or silently approve it as a player on failure.
      return json({ error: 'Login created, but staff setup failed. Do not register or approve this login as a player; check Account Approvals for a coach request.' }, 500)
    }

    const [savedProfile, savedCoach] = await Promise.all([
      admin.from('profiles').select('role, approval_status, requested_role').eq('id', data.user.id).single(),
      admin.from('coaches').select('profile_id').eq('profile_id', data.user.id).single(),
    ])
    if (savedProfile.error || savedCoach.error || !savedCoach.data ||
      savedProfile.data?.role !== 'admin' || savedProfile.data?.approval_status !== 'approved' ||
      savedProfile.data?.requested_role !== 'coach') {
      console.error('Coach account provisioning could not be confirmed.')
      return json({ error: 'Staff setup could not be verified. Refresh the Coaches list before retrying.' }, 500)
    }
    return json({ ok: true, profileId: data.user.id }, 201)
  } catch {
    console.error('Coach account request failed.')
    return json({ error: 'Account creation could not be confirmed. Refresh before retrying.' }, 500)
  }
})
