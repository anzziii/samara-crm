import { NextResponse } from "next/server";
import webpush from "web-push";
import { requireApiUser } from "@/lib/api-auth";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";

export async function POST() {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  const admin = getAdminSupabase();
  if (!publicKey || !privateKey || !subject || !admin) {
    return NextResponse.json({ error: "Push delivery is not configured." }, { status: 503 });
  }
  const { data: subscriptions, error } = await admin
    .from("push_subscriptions")
    .select("endpoint, p256dh, auth")
    .eq("user_id", auth.userId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!subscriptions?.length) {
    return NextResponse.json({ error: "This device is not registered for phone notifications." }, { status: 409 });
  }

  webpush.setVapidDetails(subject, publicKey, privateKey);
  const payload = JSON.stringify({
    title: "Samara notifications are working",
    body: "This device will receive new booking alerts.",
    url: "/",
    notificationId: `test-${Date.now()}`,
    type: "test",
  });
  const expired: string[] = [];
  let delivered = 0;
  await Promise.all(subscriptions.map(async (subscription) => {
    try {
      await webpush.sendNotification({
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.p256dh, auth: subscription.auth },
      }, payload, { TTL: 300, urgency: "high" });
      delivered += 1;
    } catch (caught) {
      const statusCode = (caught as { statusCode?: number }).statusCode;
      if (statusCode === 404 || statusCode === 410) expired.push(subscription.endpoint);
    }
  }));
  if (expired.length) await admin.from("push_subscriptions").delete().in("endpoint", expired);
  if (!delivered) {
    return NextResponse.json({ error: "The phone subscription expired. Enable notifications again on this device." }, { status: 410 });
  }
  return NextResponse.json({ delivered });
}
