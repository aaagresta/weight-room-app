import { supabase } from "@/lib/supabase";

export async function requireAdmin() {
  const { data: sessionData } = await supabase.auth.getUser();
  const user = sessionData.user;
  if (!user) return { ok: false as const, reason: "no_session" as const };

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id, role, first_name, last_name, approval_status")
    .eq("id", user.id)
    .single();

  if (error) return { ok: false as const, reason: "profile_error" as const, error };
  if (profile.role !== "admin" || profile.approval_status !== "approved") return { ok: false as const, reason: "not_admin" as const };

  return { ok: true as const, user, profile };
}

