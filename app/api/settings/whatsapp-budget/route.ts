import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/api-auth";
import { dateInTimeZone } from "@/lib/domain";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { WHATSAPP_BUDGET_MESSAGE_COST_INR } from "@/lib/whatsapp-budget";

const budgetSchema = z
  .object({
    warningLimit: z.coerce.number().min(0).max(1_000_000),
    pauseLimit: z.coerce.number().positive().max(1_000_000),
  })
  .refine((value) => value.warningLimit < value.pauseLimit, {
    message: "The warning limit must be lower than the pause limit.",
    path: ["warningLimit"],
  });

export async function POST(request: Request) {
  const auth = await requireApiUser(["owner_admin"]);
  if (!auth.ok) return auth.response;

  const parsed = budgetSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Enter valid budget limits." },
      { status: 400 },
    );
  }

  const admin = getAdminSupabase();
  if (!admin) {
    return NextResponse.json({ error: "Database is not configured." }, { status: 503 });
  }

  const { warningLimit, pauseLimit } = parsed.data;
  const { data: settings, error: settingsError } = await admin
    .from("resort_settings")
    .update({
      whatsapp_warning_limit_inr: warningLimit,
      whatsapp_pause_limit_inr: pauseLimit,
      updated_by: auth.userId,
    })
    .eq("id", true)
    .select("timezone, whatsapp_estimated_message_cost_inr")
    .single();

  if (settingsError || !settings) {
    return NextResponse.json(
      { error: settingsError?.message || "Budget settings could not be saved." },
      { status: 500 },
    );
  }

  const periodStart = `${dateInTimeZone(new Date(), settings.timezone).slice(0, 7)}-01`;
  const { data: committed, error: usageError } = await admin
    .from("whatsapp_messages")
    .select("budget_reserved_inr")
    .eq("budget_period", periodStart)
    .in("status", ["processing", "sent", "delivered", "read"]);

  if (usageError) {
    return NextResponse.json({ error: usageError.message }, { status: 500 });
  }

  const used = (committed ?? []).reduce(
    (total, row) => total + Number(row.budget_reserved_inr || 0),
    0,
  );
  const messageCost = Number(
    settings.whatsapp_estimated_message_cost_inr || WHATSAPP_BUDGET_MESSAGE_COST_INR,
  );
  const shouldPause = used + messageCost > pauseLimit;

  if (shouldPause) {
    await admin
      .from("whatsapp_messages")
      .update({
        status: "budget_paused",
        last_error: "CRM WhatsApp pause limit reached. Raise the limit in Settings to resume.",
        failure_code: "BUDGET_PAUSED",
      })
      .in("status", ["pending", "retry"]);
  } else {
    await admin
      .from("whatsapp_messages")
      .update({
        status: "pending",
        next_attempt_at: new Date().toISOString(),
        last_error: null,
        failure_code: null,
      })
      .eq("status", "budget_paused");
  }

  const { count: pausedCount } = await admin
    .from("whatsapp_messages")
    .select("id", { count: "exact", head: true })
    .eq("status", "budget_paused");

  return NextResponse.json({
    warningLimit,
    pauseLimit,
    used,
    periodStart,
    paused: shouldPause,
    pausedCount: pausedCount ?? 0,
  });
}
