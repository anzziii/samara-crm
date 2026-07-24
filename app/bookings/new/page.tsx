import { AppShell } from "@/components/AppShell";
import { BookingForm } from "@/components/BookingForm";
import { requireProfile } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function NewBookingPage() {
  const { supabase, profile } = await requireProfile(["owner_admin", "booking_staff"]);
  const [unitsResult, agentsResult] = await Promise.all([
    supabase.from("units").select("id, code, capacity, unit_type").eq("is_active", true).order("sort_order"),
    supabase.from("agents").select("id, name").eq("is_active", true).order("name"),
  ]);
  return (
    <AppShell profile={profile}>
      <BookingForm units={unitsResult.data ?? []} agents={agentsResult.data ?? []} />
    </AppShell>
  );
}
