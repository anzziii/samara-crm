import { NextResponse } from "next/server";
import { getServerSupabase } from "@/lib/supabase/server";

type ApiAuthResult =
  | {
      ok: true;
      userId: string;
      role: "owner_admin" | "booking_staff" | "owner_viewer";
    }
  | {
      ok: false;
      response: NextResponse;
    };

export async function requireApiUser(
  allowedRoles?: Array<"owner_admin" | "booking_staff" | "owner_viewer">,
): Promise<ApiAuthResult> {
  const supabase = await getServerSupabase();
  if (!supabase) {
    return { ok: false, response: NextResponse.json({ error: "Authentication is unavailable." }, { status: 503 }) };
  }
  const { data: authData } = await supabase.auth.getClaims();
  const userId = typeof authData?.claims?.sub === "string" ? authData.claims.sub : "";
  if (!userId) {
    return { ok: false, response: NextResponse.json({ error: "Unauthorized." }, { status: 401 }) };
  }
  const { data: profile } = await supabase
    .from("profiles")
    .select("role, is_active")
    .eq("id", userId)
    .maybeSingle();
  if (!profile?.is_active || (allowedRoles && !allowedRoles.includes(profile.role))) {
    return { ok: false, response: NextResponse.json({ error: "Forbidden." }, { status: 403 }) };
  }
  return {
    ok: true,
    userId,
    role: profile.role,
  };
}
