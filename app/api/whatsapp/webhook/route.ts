import { NextRequest, NextResponse } from "next/server";
import {
  applyWhatsAppWebhook,
  verifyWhatsAppWebhookSignature,
} from "@/lib/whatsapp-server";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const mode = request.nextUrl.searchParams.get("hub.mode");
  const token = request.nextUrl.searchParams.get("hub.verify_token");
  const challenge = request.nextUrl.searchParams.get("hub.challenge");
  if (
    mode === "subscribe" &&
    challenge &&
    process.env.WHATSAPP_VERIFY_TOKEN &&
    token === process.env.WHATSAPP_VERIFY_TOKEN
  ) {
    return new NextResponse(challenge, {
      status: 200,
      headers: { "content-type": "text/plain" },
    });
  }
  return NextResponse.json({ error: "Webhook verification failed." }, { status: 403 });
}

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  if (
    !verifyWhatsAppWebhookSignature(
      rawBody,
      request.headers.get("x-hub-signature-256"),
    )
  ) {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
  }
  try {
    const result = await applyWhatsAppWebhook(JSON.parse(rawBody));
    return NextResponse.json(result);
  } catch (caught) {
    console.error("WhatsApp webhook processing failed", caught);
    return NextResponse.json({ error: "Webhook processing failed." }, { status: 500 });
  }
}
