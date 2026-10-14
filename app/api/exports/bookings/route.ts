import { NextRequest, NextResponse } from "next/server";
import { getServerSupabase } from "@/lib/supabase/server";
import { isReportDate } from "@/lib/report-period";

function csvCell(value: unknown) {
  const string = String(value ?? "");
  return `"${string.replaceAll('"', '""')}"`;
}

export async function GET(request: NextRequest) {
  const supabase = await getServerSupabase();
  if (!supabase) return new NextResponse("Not configured", { status: 503 });
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return new NextResponse("Unauthorized", { status: 401 });
  const { data: profile } = await supabase.from("profiles").select("is_active").eq("id", authData.user.id).maybeSingle();
  if (!profile?.is_active) return new NextResponse("Forbidden", { status: 403 });
  const from = request.nextUrl.searchParams.get("from") || "";
  const to = request.nextUrl.searchParams.get("to") || "";
  if ((from && !isReportDate(from)) || (to && !isReportDate(to)) || (from && to && from > to)) {
    return new NextResponse("Invalid export date range", { status: 400 });
  }
  let query = supabase
    .from("bookings")
    .select("reference, guest_name, phone_display, city, category, checkin_date, checkout_date, nights, total_amount, status, source, created_at")
    .order("checkin_date");
  if (from) query = query.gte("checkin_date", from);
  if (to) query = query.lte("checkin_date", to);
  const { data, error } = await query;
  if (error) return new NextResponse("Could not export bookings", { status: 500 });
  const headers = ["Reference", "Guest", "Phone", "City", "Category", "Check-in", "Check-out", "Nights", "Total", "Status", "Source", "Created"];
  const rows = (data ?? []).map((booking) => [
    booking.reference, booking.guest_name, booking.phone_display, booking.city, booking.category,
    booking.checkin_date, booking.checkout_date, booking.nights, booking.total_amount, booking.status,
    booking.source, booking.created_at,
  ]);
  const csv = [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
  return new NextResponse(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="Samara_Bookings_${new Date().toISOString().slice(0, 10)}.csv"`,
      "cache-control": "no-store",
    },
  });
}
