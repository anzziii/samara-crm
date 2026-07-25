import { redirect } from "next/navigation";
import { getServerSupabase } from "@/lib/supabase/server";

export type ActiveProfile = {
  id: string;
  email: string;
  full_name: string | null;
  role: "owner_admin" | "booking_staff" | "owner_viewer";
  is_active: boolean;
};

export async function requireProfile(allowedRoles?: ActiveProfile["role"][]) {
  const supabase = await getServerSupabase();
  if (!supabase) redirect("/");
  const { data: authData } = await supabase.auth.getClaims();
  const claims = authData?.claims;
  const userId = typeof claims?.sub === "string" ? claims.sub : "";
  if (!userId) redirect("/");
  const { data: profile } = await supabase
    .from("profiles")
    .select("id, email, full_name, role, is_active")
    .eq("id", userId)
    .maybeSingle();
  if (!profile?.is_active) redirect("/");
  const typedProfile = profile as ActiveProfile;
  if (allowedRoles && !allowedRoles.includes(typedProfile.role)) redirect("/");
  return {
    supabase,
    user: {
      id: userId,
      email: typeof claims?.email === "string" ? claims.email : undefined,
    },
    profile: typedProfile,
  };
}
