import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/api-auth";
import { getAdminSupabase } from "@/lib/supabase/admin";

const payloadSchema = z.object({
  message: z.string().min(1).max(1000),
  digest: z.string().max(200).optional(),
  path: z.string().max(500).optional(),
});

export async function POST(request: Request) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const parsed = payloadSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid error report." }, { status: 400 });
  const admin = getAdminSupabase();
  if (!admin) return NextResponse.json({ error: "Error reporting is unavailable." }, { status: 503 });
  await admin.from("operational_alerts").insert({
    alert_type: "client_error",
    title: "Application error",
    message: parsed.data.message,
    severity: "error",
    related_entity_type: "profile",
    related_entity_id: auth.userId,
  });
  return NextResponse.json({ ok: true });
}
