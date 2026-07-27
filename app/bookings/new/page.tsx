import { AppShell } from "@/components/AppShell";
import { BookingForm } from "@/components/BookingForm";
import { requireProfile } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function NewBookingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { supabase, profile } = await requireProfile(["owner_admin", "booking_staff"]);
  const params = await searchParams;
  const checkin = typeof params.checkin === "string" ? params.checkin : undefined;
  const checkout = typeof params.checkout === "string" ? params.checkout : undefined;
  const unit = typeof params.unit === "string" ? params.unit : undefined;
  const [unitsResult, agentsResult] = await Promise.all([
    supabase.from("units").select("id, code, capacity, unit_type").eq("is_active", true).order("sort_order"),
    supabase.from("agents").select("id, name").eq("is_active", true).order("name"),
  ]);
  return (
    <AppShell profile={profile}>
      <div className="new-booking-page-enter">
        <BookingForm
          units={unitsResult.data ?? []}
          agents={agentsResult.data ?? []}
          initial={{ checkin, checkout, unit }}
        />
      </div>
    </AppShell>
  );
}
