import { NextRequest, NextResponse } from "next/server";
import webpush from "web-push";
import { requireApiUser } from "@/lib/api-auth";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { formatUnitSummary } from "@/lib/domain";

export const runtime = "nodejs";

type DispatchBody = {
  bookingId?: string;
  notificationId?: string;
};

export async function POST(request: NextRequest) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) {
    return NextResponse.json({ error: "Push delivery is not configured." }, { status: 503 });
  }

  const body = (await request.json().catch(() => ({}))) as DispatchBody;
  if (!body.bookingId && !body.notificationId) {
    return NextResponse.json({ error: "A booking or notification ID is required." }, { status: 400 });
  }

  const admin = getAdminSupabase();
  if (!admin) return NextResponse.json({ error: "Database is not configured." }, { status: 503 });

  let eventQuery = admin
    .from("notification_events")
    .select("id, title, message, href, related_booking_id, created_by, push_dispatched_at");
  eventQuery = body.notificationId
    ? eventQuery.eq("id", body.notificationId)
    : eventQuery.eq("related_booking_id", body.bookingId).order("created_at", { ascending: false }).limit(1);
  const { data: events, error: eventError } = await eventQuery;
  const event = events?.[0];
  if (eventError || !event) {
    return NextResponse.json({ error: eventError?.message || "Notification was not found." }, { status: 404 });
  }
  if (event.push_dispatched_at) {
    return NextResponse.json({ delivered: 0, skipped: true });
  }

  const { data: claimed } = await admin
    .from("notification_events")
    .update({ push_dispatched_at: new Date().toISOString() })
    .eq("id", event.id)
    .is("push_dispatched_at", null)
    .select("id")
    .maybeSingle();
  if (!claimed) return NextResponse.json({ delivered: 0, skipped: true });

  const [{ data: subscriptions }, { data: booking }] = await Promise.all([
    admin
      .from("push_subscriptions")
      .select("endpoint, p256dh, auth, user_id"),
    event.related_booking_id
      ? admin
          .from("bookings")
          .select("reference, checkin_date, checkout_date, booking_units(units(code))")
          .eq("id", event.related_booking_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  webpush.setVapidDetails(subject, publicKey, privateKey);
  const bookingUnits = booking?.booking_units as unknown as Array<{ units?: { code?: string } | null }> | undefined;
  const unitCodes =
    bookingUnits
      ?.map((item: { units?: { code?: string } | null }) => item.units?.code)
      .filter((code): code is string => Boolean(code)) ?? [];
  const detail = unitCodes.length
    ? `${event.message} · ${formatUnitSummary(unitCodes)}`
    : event.message;
  const payload = JSON.stringify({
    title: event.title,
    body: detail,
    url: event.href,
    notificationId: event.id,
    icon: "/brand/app-icons/android-chrome-192x192.png",
    badge: "/brand/png/transparent/monogram-s/white/monogram-s-white-128w.png",
  });

  const expiredEndpoints: string[] = [];
  const deliveryErrors: string[] = [];
  let delivered = 0;
  await Promise.all((subscriptions ?? []).map(async (subscription) => {
    try {
      await webpush.sendNotification({
        endpoint: subscription.endpoint,
        keys: {
          p256dh: subscription.p256dh,
          auth: subscription.auth,
        },
      }, payload, { TTL: 3600, urgency: "high" });
      delivered += 1;
    } catch (error) {
      const statusCode = (error as { statusCode?: number }).statusCode;
      if (statusCode === 404 || statusCode === 410) expiredEndpoints.push(subscription.endpoint);
      else deliveryErrors.push(error instanceof Error ? error.message : "Unknown push delivery error");
    }
  }));

  if (expiredEndpoints.length) {
    await admin.from("push_subscriptions").delete().in("endpoint", expiredEndpoints);
  }
  await admin.from("notification_events").update({
    push_delivery_count: delivered,
    push_failure_count: expiredEndpoints.length + deliveryErrors.length,
    push_last_error: deliveryErrors[0] ?? null,
  }).eq("id", event.id);

  return NextResponse.json({
    delivered,
    failed: expiredEndpoints.length + deliveryErrors.length,
    expiredSubscriptionsRemoved: expiredEndpoints.length,
  });
}
