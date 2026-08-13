import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/api-auth";
import {
  dispatchDueWhatsAppMessages,
  whatsappConfiguration,
} from "@/lib/whatsapp-server";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const auth = await requireApiUser(["owner_admin", "booking_staff"]);
  if (!auth.ok) return auth.response;
  const state = whatsappConfiguration();
  if (!state.ready) {
    return NextResponse.json(
      {
        error: state.enabled
          ? "WhatsApp automation configuration is incomplete."
          : "WhatsApp automation is not enabled yet.",
        configuration: state,
      },
      { status: 503 },
    );
  }
  const body = (await request.json().catch(() => ({}))) as {
    bookingId?: string;
    retryMessageId?: string;
  };
  if (!body.bookingId) {
    return NextResponse.json({ error: "A booking ID is required." }, { status: 400 });
  }
  try {
    if (body.retryMessageId) {
      const admin = getAdminSupabase();
      if (!admin) {
        return NextResponse.json({ error: "Database is not configured." }, { status: 503 });
      }
      const { data: message, error: messageError } = await admin
        .from("whatsapp_messages")
        .select("id, status, last_error")
        .eq("id", body.retryMessageId)
        .eq("booking_id", body.bookingId)
        .maybeSingle();
      if (messageError) throw messageError;
      const canRetry =
        message?.status === "failed"
        || message?.status === "retry"
        || (message?.status === "sent" && Boolean(message.last_error));
      if (!message || !canRetry) {
        return NextResponse.json(
          { error: "This WhatsApp message is not waiting for a retry." },
          { status: 409 },
        );
      }
      const { error: retryError } = await admin
        .from("whatsapp_messages")
        .update({
          status: "pending",
          next_attempt_at: new Date().toISOString(),
          message_id: null,
          sent_at: null,
          delivered_at: null,
          read_at: null,
          last_error: null,
          failure_code: null,
          failed_at: null,
        })
        .eq("id", body.retryMessageId)
        .eq("booking_id", body.bookingId);
      if (retryError) throw retryError;
    }
    const result = await dispatchDueWhatsAppMessages({
      origin: trustedOrigin(request),
      bookingId: body.bookingId,
      limit: 2,
    });
    return NextResponse.json(result);
  } catch (caught) {
    console.error("WhatsApp booking dispatch failed", caught);
    return NextResponse.json(
      {
        error:
          caught instanceof Error
            ? caught.message
            : "WhatsApp delivery could not be started.",
      },
      { status: 500 },
    );
  }
}

function trustedOrigin(request: NextRequest) {
  const configured = process.env.NEXT_PUBLIC_APP_URL;
  if (configured) return new URL(configured).origin;
  return request.nextUrl.origin;
}
