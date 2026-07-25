import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { BookingEditForm } from "@/components/BookingEditForm";
import { requireProfile } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function EditBookingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, profile } = await requireProfile(["owner_admin", "booking_staff"]);
  const [bookingResult, unitsResult, agentsResult, paymentsResult, commissionPaymentsResult] = await Promise.all([
    supabase.from("bookings").select("*, booking_units(units(code))").eq("id", id).maybeSingle(),
    supabase.from("units").select("id, code").eq("is_active", true).order("sort_order"),
    supabase.from("agents").select("id, name").eq("is_active", true).order("name"),
    supabase.from("guest_payment_transactions").select("amount, direction, payment_mode, note, reference, created_at").eq("booking_id", id).order("created_at"),
    supabase.from("commission_payment_transactions").select("amount, payment_mode, note, reference, created_at").eq("booking_id", id).order("created_at"),
  ]);
  if (!bookingResult.data) notFound();
  const initialUnits =
    bookingResult.data.booking_units?.map((row: { units?: { code?: string } | null }) => row.units?.code).filter(Boolean) ?? [];
  const initialPayment = (paymentsResult.data ?? []).find(
    (payment) =>
      payment.direction === "payment" &&
      (payment.reference === "INITIAL_ADVANCE" || payment.note?.startsWith("Initial payment") || payment.note?.startsWith("Initial advance")),
  );
  const initialCommission = (commissionPaymentsResult.data ?? []).find(
    (payment) =>
      payment.reference === "INITIAL_COMMISSION" ||
      payment.note?.startsWith("Initial commission"),
  );
  return (
    <AppShell profile={profile}>
      <BookingEditForm
        booking={bookingResult.data}
        units={unitsResult.data ?? []}
        agents={agentsResult.data ?? []}
        initialUnits={initialUnits}
        initialPayment={Number(initialPayment?.amount ?? 0)}
        initialPaymentMode={initialPayment?.payment_mode ?? initialCommission?.payment_mode ?? "upi"}
        initialCommissionPaid={Number(initialCommission?.amount ?? 0)}
      />
    </AppShell>
  );
}
