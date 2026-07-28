import { NextRequest, NextResponse } from "next/server";
import { dispatchDueWhatsAppMessages } from "@/lib/whatsapp-server";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  if (
    !process.env.CRON_SECRET ||
    request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`
  ) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  try {
    const result = await dispatchDueWhatsAppMessages({
      origin: trustedOrigin(request),
      limit: 50,
    });
    return NextResponse.json(result);
  } catch (caught) {
    console.error("Scheduled WhatsApp dispatch failed", caught);
    return NextResponse.json(
      {
        error:
          caught instanceof Error
            ? caught.message
            : "Scheduled WhatsApp dispatch failed.",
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
