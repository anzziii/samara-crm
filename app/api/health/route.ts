import { NextResponse } from "next/server";
import { getAdminSupabase } from "@/lib/supabase/admin";

export async function GET() {
  const admin = getAdminSupabase();
  if (!admin) return NextResponse.json({ status: "degraded" }, { status: 503 });
  const { error } = await admin.from("units").select("id", { head: true, count: "exact" }).limit(1);
  return NextResponse.json(
    { status: error ? "degraded" : "ok", checkedAt: new Date().toISOString() },
    { status: error ? 503 : 200, headers: { "cache-control": "no-store" } },
  );
}
