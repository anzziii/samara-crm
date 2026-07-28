import { NextRequest, NextResponse } from "next/server";
import { PDFDocument, PDFString, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { getServerSupabase } from "@/lib/supabase/server";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { confirmationPdfFilename, formatPdfAccommodation, formatPdfMoney } from "@/lib/pdf";
import { paymentBalance } from "@/lib/domain";

export const runtime = "nodejs";

const green = rgb(45 / 255, 90 / 255, 61 / 255);
const ink = rgb(37 / 255, 47 / 255, 42 / 255);
const muted = rgb(102 / 255, 112 / 255, 106 / 255);
const cream = rgb(248 / 255, 245 / 255, 238 / 255);
const line = rgb(222 / 255, 222 / 255, 211 / 255);

type ConfirmationBooking = {
  reference: string;
  guest_name: string;
  phone_display: string;
  city: string | null;
  category: string;
  checkin_date: string;
  checkout_date: string;
  nights: number;
  adults: number;
  children: number;
  total_amount: number;
  breakfast: string;
  pricing_type: string;
  source: string;
  commission_fixed: number;
  status: string;
  notes: string | null;
  version: number;
  created_by: string;
  agents?: { name?: string | null } | null;
  booking_units?: Array<{ units?: { code?: string | null } | null }>;
};

type ConfirmationSettings = {
  resort_name: string;
  location: string;
  map_url: string;
  confirmation_terms: string[];
  caretaker_name: string;
  caretaker_phone: string;
  pdf_footer: string;
};

type ConfirmationAmenity = { name: string; is_extra_charge: boolean; charge_amount: number | null };
type ConfirmationPayment = { amount: number; direction: string };

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await authenticatedUser(request);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const admin = getAdminSupabase();
  if (!admin) return NextResponse.json({ error: "Storage is not configured" }, { status: 503 });
  const version = request.nextUrl.searchParams.get("version");
  let query = admin.from("confirmation_versions").select("storage_path, booking_snapshot").eq("booking_id", id);
  query = version ? query.eq("version_number", Number(version)) : query.eq("state", "current");
  const { data } = await query.order("version_number", { ascending: false }).limit(1).maybeSingle();
  if (!data) return NextResponse.json({ error: "Confirmation not found" }, { status: 404 });
  const { data: file, error } = await admin.storage.from("confirmations").download(data.storage_path);
  if (error || !file) return NextResponse.json({ error: "Unable to open confirmation" }, { status: 500 });
  const snapshot = data.booking_snapshot as { reference?: string; guest_name?: string } | null;
  let reference = snapshot?.reference;
  let guestName = snapshot?.guest_name;
  if (!reference || !guestName) {
    const { data: booking } = await admin.from("bookings").select("reference, guest_name").eq("id", id).maybeSingle();
    reference = reference ?? booking?.reference;
    guestName = guestName ?? booking?.guest_name;
  }
  const filename = confirmationPdfFilename(reference ?? "Samara-booking", guestName ?? "Guest");
  const disposition = request.nextUrl.searchParams.get("download") === "1" ? "attachment" : "inline";
  return new NextResponse(await file.arrayBuffer(), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${disposition}; filename="${filename}"`,
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const auth = await authenticatedUser(request);
    if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (auth.role === "owner_viewer") return NextResponse.json({ error: "Read-only accounts cannot issue confirmations" }, { status: 403 });
    const admin = getAdminSupabase();
    if (!admin) return NextResponse.json({ error: "Confirmation service is not configured" }, { status: 503 });

    const [bookingResult, paymentsResult, settingsResult, amenitiesResult, versionsResult] = await Promise.all([
      admin.from("bookings").select("*, agents(name, phone), booking_units(units(code, unit_type))").eq("id", id).maybeSingle(),
      admin.from("guest_payment_transactions").select("amount, direction, payment_mode, paid_at").eq("booking_id", id).order("paid_at"),
      admin.from("resort_settings").select("*").eq("id", true).single(),
      admin.from("amenities").select("name, is_extra_charge, charge_amount").eq("is_active", true).order("sort_order"),
      admin
        .from("confirmation_versions")
        .select("version_number, booking_version, storage_path, state")
        .eq("booking_id", id)
        .order("version_number", { ascending: false })
        .limit(1),
    ]);
    if (!bookingResult.data || !settingsResult.data) return NextResponse.json({ error: "Booking not found" }, { status: 404 });
    const booking = bookingResult.data as ConfirmationBooking;
    const settings = settingsResult.data as ConfirmationSettings;
    const latestVersion = versionsResult.data?.[0];
    const filename = confirmationPdfFilename(booking.reference, booking.guest_name);
    if (
      request.nextUrl.searchParams.get("reuse") === "1" &&
      latestVersion?.state === "current" &&
      Number(latestVersion.booking_version) === Number(booking.version)
    ) {
      return NextResponse.json({
        version: Number(latestVersion.version_number),
        url: `/api/bookings/${id}/confirmation?version=${latestVersion.version_number}`,
        filename,
      });
    }
    const version = Number(latestVersion?.version_number ?? 0) + 1;
    const pdf = await createConfirmationPdf({
      booking,
      settings,
      amenities: (amenitiesResult.data ?? []) as ConfirmationAmenity[],
      payments: (paymentsResult.data ?? []) as ConfirmationPayment[],
      origin: request.nextUrl.origin,
    });
    const storagePath = `${id}/v${version}/${filename}`;
    const { error: uploadError } = await admin.storage
      .from("confirmations")
      .upload(storagePath, pdf, { contentType: "application/pdf", upsert: false });
    if (uploadError) return NextResponse.json({ error: uploadError.message }, { status: 500 });

    const snapshot = {
      reference: booking.reference,
      guest_name: booking.guest_name,
      phone_display: booking.phone_display,
      city: booking.city,
      category: booking.category,
      checkin_date: booking.checkin_date,
      checkout_date: booking.checkout_date,
      nights: booking.nights,
      adults: booking.adults,
      children: booking.children,
      units: unitCodes(booking),
      total_amount: booking.total_amount,
      pricing_type: booking.pricing_type,
      breakfast: booking.breakfast,
      source: booking.source,
      agent_name: booking.agents?.name ?? null,
      commission_fixed: booking.commission_fixed,
      status: booking.status,
      notes: booking.notes,
      issued_at: new Date().toISOString(),
    };
    await admin.from("confirmation_versions").update({ state: "superseded" }).eq("booking_id", id).eq("state", "current");
    const { error: insertError } = await admin.from("confirmation_versions").insert({
      booking_id: id,
      version_number: version,
      booking_version: booking.version,
      booking_snapshot: snapshot,
      storage_path: storagePath,
      state: "current",
      generated_by: auth.userId ?? booking.created_by,
    });
    if (insertError) {
      await admin.storage.from("confirmations").remove([storagePath]);
      return NextResponse.json({ error: insertError.message }, { status: 500 });
    }
    return NextResponse.json({
      version,
      url: `/api/bookings/${id}/confirmation?version=${version}`,
      filename,
    });
  } catch (error) {
    console.error("Booking confirmation generation failed", error);
    return NextResponse.json(
      { error: "The confirmation could not be generated. Please try again." },
      { status: 500 },
    );
  }
}

async function authenticatedUser(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (
    cronSecret &&
    request.headers.get("authorization") === `Bearer ${cronSecret}`
  ) {
    return { userId: null, role: "owner_admin" as const };
  }
  const supabase = await getServerSupabase();
  if (!supabase) return null;
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return null;
  const { data: profile } = await supabase.from("profiles").select("role, is_active").eq("id", userData.user.id).maybeSingle();
  if (!profile?.is_active) return null;
  return {
    userId: userData.user.id,
    role: profile.role as "owner_admin" | "booking_staff" | "owner_viewer",
  };
}

async function createConfirmationPdf({
  booking,
  settings,
  amenities,
  payments,
  origin,
}: {
  booking: ConfirmationBooking;
  settings: ConfirmationSettings;
  amenities: ConfirmationAmenity[];
  payments: ConfirmationPayment[];
  origin: string;
}) {
  const document = await PDFDocument.create();
  document.setTitle(`${booking.reference} · Samara booking confirmation`);
  document.setAuthor(settings.resort_name);
  document.setSubject("Official guest booking confirmation");
  document.setCreator("Samara CRM");
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  let mapIcon: Awaited<ReturnType<typeof document.embedPng>> | null = null;
  const page = document.addPage([595.28, 841.89]);
  page.drawRectangle({ x: 0, y: 0, width: 595.28, height: 841.89, color: cream });
  page.drawRectangle({ x: 0, y: 724, width: 595.28, height: 118, color: green });
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    const logoResponse = await fetch(
      `${origin}/brand/png/transparent/logo-full/white/logo-full-white-512w.png`,
      { signal: controller.signal },
    );
    clearTimeout(timeout);
    if (!logoResponse.ok) throw new Error("Logo unavailable");
    const logoBytes = await logoResponse.arrayBuffer();
    const logo = await document.embedPng(logoBytes);
    const size = logo.scaleToFit(148, 66);
    page.drawImage(logo, { x: 42, y: 753, width: size.width, height: size.height });
  } catch {
    page.drawText("SAMARA", { x: 42, y: 782, size: 25, font: bold, color: rgb(1, 1, 1) });
  }
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    const iconResponse = await fetch(`${origin}/brand/icons/location-map-samara.png`, {
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!iconResponse.ok) throw new Error("Map icon unavailable");
    mapIcon = await document.embedPng(await iconResponse.arrayBuffer());
  } catch {
    mapIcon = null;
  }
  page.drawText("OFFICIAL BOOKING CONFIRMATION", { x: 322, y: 793, size: 8, font: bold, color: rgb(0.88, 0.94, 0.9) });
  page.drawText(booking.reference, { x: 322, y: 768, size: 19, font: bold, color: rgb(1, 1, 1) });

  page.drawText("CONFIRMED FOR", { x: 42, y: 692, size: 8, font: bold, color: green });
  page.drawText(booking.guest_name, { x: 42, y: 667, size: 20, font: bold, color: ink });
  page.drawText(`${booking.phone_display}${booking.city ? ` · ${booking.city}` : ""}`, { x: 42, y: 649, size: 9.5, font: regular, color: muted });
  const totalGuests = booking.adults + booking.children;
  page.drawRectangle({ x: 402, y: 643, width: 151, height: 54, color: rgb(0.91, 0.95, 0.92), borderColor: green, borderWidth: 0.8 });
  page.drawText("TOTAL GUESTS", { x: 416, y: 680, size: 7.5, font: bold, color: green });
  page.drawText(`${totalGuests}`, { x: 416, y: 653, size: 22, font: bold, color: ink });
  page.drawText(`${booking.adults} adults · ${booking.children} children`, { x: 452, y: 658, size: 7.5, font: regular, color: muted });
  drawRule(page, 625);

  drawField(page, bold, regular, "CHECK-IN", formatDate(booking.checkin_date), "From 2:00 PM", 42, 590);
  drawField(page, bold, regular, "CHECK-OUT", formatDate(booking.checkout_date), "By 11:00 AM", 215, 590);
  drawField(page, bold, regular, "STAY", `${booking.nights} night${booking.nights === 1 ? "" : "s"}`, "Confirmed stay", 402, 590);
  drawRule(page, 538);
  page.drawText("ACCOMMODATION", { x: 42, y: 504, size: 7.5, font: bold, color: green });
  page.drawText(formatPdfAccommodation(unitCodes(booking)), { x: 42, y: 482, size: 12, font: bold, color: ink });
  page.drawText(title(booking.category), { x: 42, y: 466, size: 7.5, font: regular, color: muted });
  drawField(page, bold, regular, "BREAKFAST", title(booking.breakfast), "Included only when specified", 360, 504);

  page.drawRectangle({ x: 42, y: 390, width: 511, height: 82, color: green });
  const financials = paymentBalance(Number(booking.total_amount), payments);
  moneyField(page, regular, bold, "TOTAL BOOKING VALUE", financials.payable, 62, 438);
  moneyField(page, regular, bold, "ADVANCE RECEIVED", financials.collected, 238, 438);
  moneyField(page, regular, bold, "BALANCE DUE", financials.balance, 402, 438);
  page.drawText("Balance must be settled before check-in.", { x: 62, y: 405, size: 8.5, font: regular, color: rgb(0.9, 0.95, 0.91) });

  page.drawText("INCLUDED AMENITIES", { x: 42, y: 354, size: 8, font: bold, color: green });
  const included = amenities.filter((item) => !item.is_extra_charge).map((item) => item.name).join(" · ");
  drawWrapped(page, included, { x: 42, y: 334, maxWidth: 380, size: 8.8, lineHeight: 13, font: regular, color: ink });
  const extras = amenities.filter((item) => item.is_extra_charge).map((item) => `${item.name} (${formatMoney(Number(item.charge_amount ?? 0))})`).join(" · ");
  page.drawText("EXTRAS", { x: 42, y: 290, size: 8, font: bold, color: green });
  drawWrapped(page, extras, { x: 42, y: 271, maxWidth: 380, size: 8.8, lineHeight: 13, font: regular, color: ink });

  page.drawRectangle({
    x: 404,
    y: 287,
    width: 149,
    height: 49,
    color: rgb(0.92, 0.96, 0.93),
    borderColor: green,
    borderWidth: 1,
  });
  if (mapIcon) {
    const iconSize = mapIcon.scaleToFit(34, 34);
    page.drawImage(mapIcon, {
      x: 414,
      y: 294.5,
      width: iconSize.width,
      height: iconSize.height,
    });
  } else {
    page.drawRectangle({ x: 414, y: 296, width: 29, height: 29, color: green });
  }
  page.drawText("GOOGLE MAPS", { x: 454, y: 314, size: 8.5, font: bold, color: green });
  page.drawText("Tap for directions", { x: 454, y: 298, size: 7.2, font: regular, color: ink });
  addUriLink(page, settings.map_url, 404, 287, 149, 49);

  page.drawText("IMPORTANT TERMS", { x: 42, y: 226, size: 8, font: bold, color: green });
  let y = 207;
  for (const [index, term] of (settings.confirmation_terms as string[]).slice(0, 7).entries()) {
    const lines = wrap(String(term), regular, 7.5, 486);
    if (y - lines.length * 10.5 < 135) break;
    page.drawText(`${index + 1}.`, { x: 42, y, size: 7.5, font: bold, color: green });
    for (const lineText of lines) {
      page.drawText(lineText, { x: 58, y, size: 7.5, font: regular, color: ink });
      y -= 10.5;
    }
    y -= 2;
  }
  page.drawRectangle({ x: 42, y: 65, width: 511, height: 54, color: rgb(0.91, 0.95, 0.92), borderColor: green, borderWidth: 0.9 });
  page.drawText("CARETAKER / CHECK-IN SUPPORT", { x: 58, y: 101, size: 7.2, font: bold, color: green });
  page.drawText(settings.caretaker_name, { x: 58, y: 78, size: 12.5, font: bold, color: ink });
  page.drawText(settings.caretaker_phone, { x: 377, y: 79, size: 11.5, font: bold, color: green });
  page.drawRectangle({ x: 0, y: 0, width: 595.28, height: 52, color: green });
  page.drawText(`${settings.resort_name} · ${settings.location}`, { x: 42, y: 30, size: 8.5, font: bold, color: rgb(1, 1, 1) });
  page.drawText(settings.pdf_footer, { x: 42, y: 16, size: 7.2, font: regular, color: rgb(0.9, 0.95, 0.91) });
  return document.save();
}

function unitCodes(booking: ConfirmationBooking) {
  return (booking.booking_units ?? []).map((item) => item.units?.code).filter((code): code is string => Boolean(code));
}
function title(value: string) {
  return String(value).replaceAll("_", " ").replace(/\b\w/g, (character) => character.toUpperCase());
}
function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(`${value}T00:00:00+05:30`));
}
function formatMoney(value: number) {
  return formatPdfMoney(value);
}
function drawRule(page: PDFPage, y: number) {
  page.drawLine({ start: { x: 42, y }, end: { x: 553, y }, thickness: 0.7, color: line });
}
function drawField(page: PDFPage, bold: PDFFont, regular: PDFFont, label: string, value: string, note: string, x: number, y: number) {
  page.drawText(label, { x, y, size: 7.5, font: bold, color: green });
  page.drawText(value, { x, y: y - 22, size: 12, font: bold, color: ink });
  page.drawText(note, { x, y: y - 38, size: 7.5, font: regular, color: muted });
}
function moneyField(page: PDFPage, regular: PDFFont, bold: PDFFont, label: string, value: number, x: number, y: number) {
  page.drawText(label, { x, y, size: 7, font: regular, color: rgb(0.84, 0.91, 0.86) });
  page.drawText(formatMoney(value), { x, y: y - 23, size: 14, font: bold, color: rgb(1, 1, 1) });
}
function wrap(text: string, font: PDFFont, size: number, maxWidth: number) {
  const lines: string[] = [];
  let lineText = "";
  for (const word of text.split(/\s+/)) {
    const test = lineText ? `${lineText} ${word}` : word;
    if (font.widthOfTextAtSize(test, size) > maxWidth && lineText) {
      lines.push(lineText);
      lineText = word;
    } else lineText = test;
  }
  if (lineText) lines.push(lineText);
  return lines;
}
function drawWrapped(page: PDFPage, text: string, options: { x: number; y: number; maxWidth: number; size: number; lineHeight: number; font: PDFFont; color: ReturnType<typeof rgb> }) {
  wrap(text, options.font, options.size, options.maxWidth).forEach((lineText, index) => page.drawText(lineText, { x: options.x, y: options.y - index * options.lineHeight, size: options.size, font: options.font, color: options.color }));
}
function addUriLink(page: PDFPage, url: string, x: number, y: number, width: number, height: number) {
  const annotation = page.doc.context.register(
    page.doc.context.obj({
      Type: "Annot",
      Subtype: "Link",
      Rect: [x, y, x + width, y + height],
      Border: [0, 0, 0],
      A: {
        Type: "Action",
        S: "URI",
        URI: PDFString.of(url),
      },
    }),
  );
  page.node.addAnnot(annotation);
}
