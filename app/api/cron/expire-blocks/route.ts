import { NextRequest, NextResponse } from "next/server";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const expected = process.env.CRON_SECRET;
  const provided = request.headers.get("authorization");
  if (!expected || provided !== `Bearer ${expected}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const admin = getAdminSupabase();
  if (!admin) return NextResponse.json({ error: "Database is not configured" }, { status: 503 });
  const startedAt = new Date().toISOString();
  const { data: run } = await admin
    .from("scheduled_job_runs")
    .insert({ job_name: "expire-blocked-bookings", status: "running", started_at: startedAt })
    .select("id")
    .single();
  const { data, error } = await admin.rpc("expire_blocked_bookings");
  if (run?.id) {
    await admin
      .from("scheduled_job_runs")
      .update({
        status: error ? "failed" : "succeeded",
        finished_at: new Date().toISOString(),
        processed_count: Number(data ?? 0),
        error_message: error?.message ?? null,
      })
      .eq("id", run.id);
  }
  return NextResponse.json(error ? { error: error.message } : { expired: Number(data ?? 0) }, { status: error ? 500 : 200 });
}
