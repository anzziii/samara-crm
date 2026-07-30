import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/api-auth";
import {
  sendWhatsAppConfirmationTest,
  whatsappConfiguration,
} from "@/lib/whatsapp-server";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const cronAuthorized =
    Boolean(cronSecret) &&
    request.headers.get("authorization") === `Bearer ${cronSecret}`;
  let actorId: string | null = null;
  if (!cronAuthorized) {
    const auth = await requireApiUser(["owner_admin"]);
    if (!auth.ok) return auth.response;
    actorId = auth.userId;
  }

  const configuration = whatsappConfiguration();
  if (!configuration.ready) {
    return NextResponse.json(
      {
        error: configuration.enabled
          ? "WhatsApp automation configuration is incomplete."
          : "WhatsApp automation is not enabled yet.",
        configuration,
      },
      { status: 503 },
    );
  }
  const body = (await request.json().catch(() => ({}))) as {
    bookingId?: string;
    recipient?: string;
  };
  if (!body.bookingId || !body.recipient) {
    return NextResponse.json(
      { error: "A booking ID and recipient phone number are required." },
      { status: 400 },
    );
  }

  try {
    const result = await sendWhatsAppConfirmationTest({
      origin: trustedOrigin(request),
      bookingId: body.bookingId,
      recipient: body.recipient,
      actorId,
    });
    return NextResponse.json(result);
  } catch (caught) {
    console.error("WhatsApp confirmation test failed", caught);
    return NextResponse.json(
      {
        error:
          caught instanceof Error
            ? caught.message
            : "The WhatsApp confirmation test could not be sent.",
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
