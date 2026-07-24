import { redirect } from "next/navigation";
import { getServerSupabase } from "@/lib/supabase/server";

export type ActiveProfile = {
  email: string;
  full_name: string | null;
  role: "owner_admin" | "booking_staff" | "owner_viewer";
  is_active: boolean;
};

export async function requireProfile(allowedRoles?: ActiveProfile["role"][]) {
  const supabase = await getServerSupabase();
  if (!supabase) redirect("/");
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) redirect("/");
  const { data: profile } = await supabase
    .from("profiles")
    .select("email, full_name, role, is_active")
    .eq("id", authData.user.id)
    .maybeSingle();
  if (!profile?.is_active) redirect("/");
  const typedProfile = profile as ActiveProfile;
  if (allowedRoles && !allowedRoles.includes(typedProfile.role)) redirect("/");
  return { supabase, user: authData.user, profile: typedProfile };
}
