import { normalizeWhatsAppPhone } from "@/lib/whatsapp";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET() {
  const admin = getAdminSupabase();
  if (!admin) {
    return new Response("Caretaker contact is unavailable.", { status: 503 });
  }

  const { data, error } = await admin
    .from("resort_settings")
    .select("caretaker_phone")
    .eq("id", true)
    .single();
  if (error || !data?.caretaker_phone) {
    return new Response("Caretaker contact is unavailable.", { status: 503 });
  }

  try {
    const phone = normalizeWhatsAppPhone(data.caretaker_phone);
    return Response.redirect(`https://wa.me/${phone}`, 307);
  } catch {
    return new Response("Caretaker contact is unavailable.", { status: 503 });
  }
}
