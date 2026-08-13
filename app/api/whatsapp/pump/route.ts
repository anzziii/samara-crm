import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/api-auth";
import {
  dispatchDueWhatsAppMessages,
  whatsappConfiguration,
} from "@/lib/whatsapp-server";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const auth = await requireApiUser(["owner_admin", "booking_staff"]);
  if (!auth.ok) return auth.response;
  if (!whatsappConfiguration().ready) {
    return NextResponse.json({ processed: 0, skipped: true });
  }
  try {
    const result = await dispatchDueWhatsAppMessages({
      origin: trustedOrigin(request),
      limit: 25,
    });
    return NextResponse.json(result);
  } catch (caught) {
    console.error("WhatsApp queue pump failed", caught);
    return NextResponse.json(
      {
        error:
          caught instanceof Error
            ? caught.message
            : "WhatsApp queue processing failed.",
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
