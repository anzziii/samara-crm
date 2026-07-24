import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { BookingEditForm } from "@/components/BookingEditForm";
import { requireProfile } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function EditBookingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, profile } = await requireProfile(["owner_admin", "booking_staff"]);
  const [bookingResult, unitsResult, agentsResult] = await Promise.all([
    supabase.from("bookings").select("*, booking_units(units(code))").eq("id", id).maybeSingle(),
    supabase.from("units").select("id, code").eq("is_active", true).order("sort_order"),
    supabase.from("agents").select("id, name").eq("is_active", true).order("name"),
  ]);
  if (!bookingResult.data) notFound();
  const initialUnits =
    bookingResult.data.booking_units?.map((row: { units?: { code?: string } | null }) => row.units?.code).filter(Boolean) ?? [];
  return <AppShell profile={profile}><BookingEditForm booking={bookingResult.data} units={unitsResult.data ?? []} agents={agentsResult.data ?? []} initialUnits={initialUnits} /></AppShell>;
}
