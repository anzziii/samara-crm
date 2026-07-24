import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireProfile();
  const [agentResult, bookingsResult, paymentsResult] = await Promise.all([
    supabase.from("agents").select("name, phone, email").eq("id", id).maybeSingle(),
    supabase.from("bookings").select("id, reference, guest_name, checkin_date, checkout_date, status, total_amount, commission_fixed").eq("agent_id", id).order("checkin_date"),
    supabase.from("commission_payment_transactions").select("booking_id, amount, payment_mode, paid_at, note").eq("agent_id", id).order("paid_at"),
  ]);
  if (!agentResult.data) return NextResponse.json({ error: "Agent not found" }, { status: 404 });
  const paidByBooking = new Map<string, number>();
  (paymentsResult.data ?? []).forEach((payment) => paidByBooking.set(payment.booking_id, (paidByBooking.get(payment.booking_id) ?? 0) + Number(payment.amount)));
  const headings = ["Reference", "Guest", "Check-in", "Check-out", "Status", "Booking value", "Commission fixed", "Commission paid", "Commission outstanding"];
  const rows = (bookingsResult.data ?? []).map((booking) => [
    booking.reference,
    booking.guest_name,
    booking.checkin_date,
    booking.checkout_date,
    booking.status,
    booking.total_amount,
    booking.commission_fixed,
    paidByBooking.get(booking.id) ?? 0,
    Number(booking.commission_fixed) - (paidByBooking.get(booking.id) ?? 0),
  ]);
  const csv = [headings, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
  const safeName = agentResult.data.name.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase();
  return new NextResponse(`\uFEFF${csv}`, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${safeName}-commission-statement.csv"` },
  });
}

function csvCell(value: unknown) {
  const text = String(value ?? "");
  return `"${text.replaceAll('"', '""')}"`;
}
