import { NextResponse } from "next/server";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";

export const runtime = "nodejs";

type DeleteBookingResult = {
  reference?: string;
  storage_paths?: string[];
};

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const supabase = await getServerSupabase();
  if (!supabase) {
    return NextResponse.json({ error: "The production connection is unavailable." }, { status: 503 });
  }

  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, is_active")
    .eq("id", userData.user.id)
    .maybeSingle();
  if (!profile?.is_active || profile.role !== "owner_admin") {
    return NextResponse.json(
      { error: "Only an owner administrator can permanently delete bookings." },
      { status: 403 },
    );
  }

  const admin = getAdminSupabase();
  if (!admin) {
    return NextResponse.json({ error: "The administration service is unavailable." }, { status: 503 });
  }

  const { data, error } = await admin.rpc("delete_booking_admin", {
    p_booking_id: id,
    p_actor_id: userData.user.id,
  });
  if (error) {
    const status = error.message.includes("not found") ? 404 : 400;
    return NextResponse.json({ error: error.message }, { status });
  }

  const result = (data ?? {}) as DeleteBookingResult;
  const storagePaths = Array.isArray(result.storage_paths) ? result.storage_paths : [];
  if (storagePaths.length) {
    const { error: storageError } = await admin.storage.from("confirmations").remove(storagePaths);
    if (storageError) {
      console.error("Booking deleted but confirmation cleanup failed", storageError);
    }
  }

  return NextResponse.json({ deleted: true, reference: result.reference ?? null });
}
