import { createHmac, timingSafeEqual } from "node:crypto";
import { formatDate, formatINR, paymentBalance } from "@/lib/domain";
import { getAdminSupabase } from "@/lib/supabase/admin";
import {
  isRetryableWhatsAppHttpStatus,
  isWhatsAppPreArrivalEligible,
  normalizeWhatsAppPhone,
  selectWhatsAppConfirmationTemplate,
  WHATSAPP_TEMPLATE_NAMES,
  whatsappKindLabel,
  whatsappRetryDelayMinutes,
  type WhatsAppDeliveryStatus,
  type WhatsAppMessageKind,
} from "@/lib/whatsapp";

type AdminClient = NonNullable<ReturnType<typeof getAdminSupabase>>;

type WhatsAppJob = {
  id: string;
  booking_id: string;
  kind: WhatsAppMessageKind;
  recipient_phone: string;
  template_name: string;
  status: WhatsAppDeliveryStatus;
  scheduled_for: string;
  next_attempt_at: string;
  attempt_count: number;
  message_id: string | null;
  confirmation_version: number | null;
  last_error: string | null;
  sent_at: string | null;
};

type WhatsAppBudgetClaim = {
  claimed: boolean;
  budget_paused: boolean;
  warning_reached: boolean;
  usage_before: number;
  usage_after: number;
  warning_limit: number;
  pause_limit: number;
  budget_period: string | null;
};

type BookingForMessage = {
  id: string;
  reference: string;
  guest_name: string;
  phone_display: string;
  checkin_date: string;
  checkout_date: string;
  total_amount: number;
  status: string;
  created_by: string;
  created_at: string;
  whatsapp_automation_enabled: boolean;
};

type WhatsAppConfiguration = {
  graphVersion: string;
  phoneNumberId: string;
  accessToken: string;
  language: string;
  confirmationTemplate: string;
  lateConfirmationTemplate: string;
  preArrivalTemplate: string;
  cronSecret: string;
};

type MetaErrorBody = {
  error?: {
    code?: number;
    error_subcode?: number;
    message?: string;
    type?: string;
  };
};

class WhatsAppSendError extends Error {
  retryable: boolean;
  code: string;

  constructor(message: string, options: { retryable?: boolean; code?: string } = {}) {
    super(message);
    this.name = "WhatsAppSendError";
    this.retryable = options.retryable ?? false;
    this.code = options.code ?? "WHATSAPP_SEND_FAILED";
  }
}

export function whatsappConfiguration() {
  const enabled = process.env.WHATSAPP_AUTOMATION_ENABLED === "true";
  const required = {
    WHATSAPP_PHONE_NUMBER_ID: process.env.WHATSAPP_PHONE_NUMBER_ID,
    WHATSAPP_ACCESS_TOKEN: process.env.WHATSAPP_ACCESS_TOKEN,
    CRON_SECRET: process.env.CRON_SECRET,
  };
  const missing = Object.entries(required)
    .filter(([, value]) => !value)
    .map(([key]) => key);

  return {
    enabled,
    ready: enabled && missing.length === 0,
    missing,
  };
}

function getConfiguration(): WhatsAppConfiguration {
  const state = whatsappConfiguration();
  if (!state.ready) {
    throw new WhatsAppSendError(
      state.enabled
        ? `WhatsApp configuration is incomplete: ${state.missing.join(", ")}.`
        : "WhatsApp automation is not enabled.",
      { code: "WHATSAPP_NOT_CONFIGURED" },
    );
  }
  const confirmationTemplate =
    process.env.WHATSAPP_CONFIRMATION_TEMPLATE || WHATSAPP_TEMPLATE_NAMES.confirmation;
  return {
    graphVersion: process.env.WHATSAPP_GRAPH_VERSION || "v25.0",
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID!,
    accessToken: process.env.WHATSAPP_ACCESS_TOKEN!,
    language: process.env.WHATSAPP_TEMPLATE_LANGUAGE || "en",
    confirmationTemplate,
    lateConfirmationTemplate:
      process.env.WHATSAPP_LATE_CONFIRMATION_TEMPLATE ||
      WHATSAPP_TEMPLATE_NAMES.lateConfirmation,
    preArrivalTemplate:
      process.env.WHATSAPP_PREARRIVAL_TEMPLATE || WHATSAPP_TEMPLATE_NAMES.preArrival,
    cronSecret: process.env.CRON_SECRET!,
  };
}

export async function dispatchDueWhatsAppMessages(options: {
  origin: string;
  bookingId?: string;
  limit?: number;
}) {
  const configuration = getConfiguration();
  const admin = getAdminSupabase();
  if (!admin) {
    throw new WhatsAppSendError("The production database is not configured.", {
      code: "DATABASE_NOT_CONFIGURED",
    });
  }

  await flagStaleUndelivered(admin);

  const now = new Date().toISOString();
  let query = admin
    .from("whatsapp_messages")
    .select("*")
    .in("status", ["pending", "retry"])
    .lte("scheduled_for", now)
    .lte("next_attempt_at", now)
    .order("scheduled_for")
    .limit(options.limit ?? 25);
  if (options.bookingId) query = query.eq("booking_id", options.bookingId);
  const { data: jobs, error } = await query;
  if (error) throw new WhatsAppSendError(error.message, { code: "QUEUE_READ_FAILED" });

  let sent = 0;
  let failed = 0;
  let skipped = 0;
  let budgetPaused = 0;
  for (const candidate of (jobs ?? []) as WhatsAppJob[]) {
    const attempt = Number(candidate.attempt_count) + 1;
    const { data: budgetClaim, error: claimError } = await admin
      .rpc("reserve_whatsapp_budget", { p_message_id: candidate.id })
      .maybeSingle();
    if (claimError) {
      throw new WhatsAppSendError(claimError.message, { code: "BUDGET_CLAIM_FAILED" });
    }
    const claim = budgetClaim as WhatsAppBudgetClaim | null;
    if (!claim?.claimed) {
      if (claim?.budget_paused) budgetPaused += 1;
      else skipped += 1;
      continue;
    }
    const job: WhatsAppJob = {
      ...candidate,
      status: "processing",
      attempt_count: attempt,
    };
    try {
      const result = await sendJob(admin, configuration, job, options.origin);
      await admin
        .from("whatsapp_messages")
        .update({
          status: "sent",
          message_id: result.messageId,
          template_name: result.templateName,
          confirmation_version: result.confirmationVersion,
          sent_at: new Date().toISOString(),
          failed_at: null,
          last_error: null,
          failure_code: null,
        })
        .eq("id", job.id);
      sent += 1;
    } catch (caught) {
      const sendError =
        caught instanceof WhatsAppSendError
          ? caught
          : new WhatsAppSendError(
              caught instanceof Error ? caught.message : "WhatsApp delivery failed.",
              { retryable: true },
            );
      if (
        sendError.code === "BOOKING_NOT_CONFIRMED" ||
        sendError.code === "REMINDER_NOT_ELIGIBLE" ||
        sendError.code === "WHATSAPP_AUTOMATION_DISABLED"
      ) {
        await admin
          .from("whatsapp_messages")
          .update({ budget_period: null, budget_reserved_inr: 0 })
          .eq("id", job.id);
        skipped += 1;
        continue;
      }
      const willRetry = sendError.retryable && attempt < 5;
      const retryAt = new Date(
        Date.now() + whatsappRetryDelayMinutes(attempt) * 60_000,
      ).toISOString();
      await admin
        .from("whatsapp_messages")
        .update({
          status: willRetry ? "retry" : "failed",
          next_attempt_at: willRetry ? retryAt : now,
          last_error: safeError(sendError.message),
          failure_code: sendError.code,
          failed_at: willRetry ? null : now,
          ...(willRetry ? {} : { budget_period: null, budget_reserved_inr: 0 }),
        })
        .eq("id", job.id);
      if (!willRetry) await createFailureNotification(admin, job, sendError.message);
      failed += 1;
    }
  }

  return {
    processed: (jobs ?? []).length,
    sent,
    failed,
    skipped,
    budgetPaused,
  };
}

export async function sendWhatsAppConfirmationTest(options: {
  origin: string;
  bookingId: string;
  recipient: string;
  actorId?: string | null;
}) {
  const configuration = getConfiguration();
  const admin = getAdminSupabase();
  if (!admin) {
    throw new WhatsAppSendError("The production database is not configured.", {
      code: "DATABASE_NOT_CONFIGURED",
    });
  }
  const { data: bookingData, error: bookingError } = await admin
    .from("bookings")
    .select(
      "id, reference, guest_name, phone_display, checkin_date, checkout_date, total_amount, status, created_by, created_at, whatsapp_automation_enabled",
    )
    .eq("id", options.bookingId)
    .maybeSingle();
  if (bookingError || !bookingData) {
    throw new WhatsAppSendError(bookingError?.message || "The booking was not found.", {
      code: "BOOKING_NOT_FOUND",
    });
  }
  const booking = bookingData as BookingForMessage;
  if (booking.status !== "confirmed") {
    throw new WhatsAppSendError("Only a confirmed booking can be used for this test.", {
      code: "BOOKING_NOT_CONFIRMED",
    });
  }

  const recipient = normalizeWhatsAppPhone(options.recipient);
  const templateName = confirmationTemplateForBooking(configuration, booking);
  const confirmation = await prepareConfirmation(
    admin,
    configuration,
    booking,
    options.origin,
  );
  const messageId = await sendTemplate(configuration, {
    recipient,
    templateName,
    components: [
      {
        type: "header",
        parameters: [
          {
            type: "document",
            document: {
              id: confirmation.mediaId,
              filename: confirmation.filename,
            },
          },
        ],
      },
      {
        type: "body",
        parameters: [
          textParameter(booking.guest_name),
          textParameter(booking.reference),
          textParameter(formatDate(booking.checkin_date)),
        ],
      },
    ],
  });

  await admin.from("audit_events").insert({
    entity_type: "booking",
    entity_id: booking.id,
    action: "whatsapp_confirmation_test_sent",
    after_data: {
      reference: booking.reference,
      recipient_last4: recipient.slice(-4),
      template_name: templateName,
      confirmation_version: confirmation.version,
      message_id: messageId,
    },
    reason: "Owner-authorized WhatsApp production verification",
    actor_id: options.actorId ?? null,
  });

  return {
    messageId,
    reference: booking.reference,
    confirmationVersion: confirmation.version,
    filename: confirmation.filename,
    recipientLast4: recipient.slice(-4),
  };
}

async function sendJob(
  admin: AdminClient,
  configuration: WhatsAppConfiguration,
  job: WhatsAppJob,
  origin: string,
) {
  const { data: bookingData, error: bookingError } = await admin
    .from("bookings")
    .select(
      "id, reference, guest_name, phone_display, checkin_date, checkout_date, total_amount, status, created_by, created_at, whatsapp_automation_enabled",
    )
    .eq("id", job.booking_id)
    .maybeSingle();
  if (bookingError || !bookingData) {
    throw new WhatsAppSendError(bookingError?.message || "The booking was not found.", {
      code: "BOOKING_NOT_FOUND",
    });
  }
  const booking = bookingData as BookingForMessage;
  if (booking.whatsapp_automation_enabled === false) {
    await admin
      .from("whatsapp_messages")
      .update({
        status: "skipped",
        last_error: "WhatsApp automation was turned off for this booking.",
      })
      .eq("id", job.id);
    throw new WhatsAppSendError("WhatsApp automation is turned off for this booking.", {
      code: "WHATSAPP_AUTOMATION_DISABLED",
    });
  }
  if (booking.status !== "confirmed") {
    await admin
      .from("whatsapp_messages")
      .update({
        status: "skipped",
        last_error: "The booking is no longer confirmed.",
      })
      .eq("id", job.id);
    throw new WhatsAppSendError("The booking is no longer confirmed.", {
      code: "BOOKING_NOT_CONFIRMED",
    });
  }

  if (
    job.kind === "pre_arrival" &&
    !isWhatsAppPreArrivalEligible(booking.created_at, booking.checkin_date)
  ) {
    await admin
      .from("whatsapp_messages")
      .update({
        status: "skipped",
        last_error:
          "Pre-arrival reminders require at least two calendar days between booking creation and check-in.",
      })
      .eq("id", job.id);
    throw new WhatsAppSendError(
      "The booking was created too close to check-in for a pre-arrival reminder.",
      { code: "REMINDER_NOT_ELIGIBLE" },
    );
  }

  const recipient = normalizeWhatsAppPhone(booking.phone_display);
  if (job.kind === "confirmation") {
    const confirmation = await prepareConfirmation(
      admin,
      configuration,
      booking,
      origin,
    );
    const templateName = confirmationTemplateForBooking(configuration, booking);
    const messageId = await sendTemplate(configuration, {
      recipient,
      templateName,
      components: [
        {
          type: "header",
          parameters: [
            {
              type: "document",
              document: {
                id: confirmation.mediaId,
                filename: confirmation.filename,
              },
            },
          ],
        },
        {
          type: "body",
          parameters: [
            textParameter(booking.guest_name),
            textParameter(booking.reference),
            textParameter(formatDate(booking.checkin_date)),
          ],
        },
      ],
    });
    return {
      messageId,
      templateName,
      confirmationVersion: confirmation.version,
    };
  }

  const paymentsResult = await admin
    .from("guest_payment_transactions")
    .select("amount, direction")
    .eq("booking_id", booking.id);
  if (paymentsResult.error) {
    throw new WhatsAppSendError(
      paymentsResult.error.message || "Guest payment information is unavailable.",
      { retryable: true, code: "MESSAGE_DATA_UNAVAILABLE" },
    );
  }
  const balance = paymentBalance(
    Number(booking.total_amount),
    paymentsResult.data ?? [],
  ).balance;
  const templateName = configuration.preArrivalTemplate;
  const messageId = await sendTemplate(configuration, {
    recipient,
    templateName,
    components: [
      {
        type: "body",
        parameters: [
          textParameter(booking.guest_name),
          textParameter(booking.reference),
          textParameter(formatDate(booking.checkin_date)),
          textParameter(formatINR(balance)),
        ],
      },
    ],
  });
  return { messageId, templateName, confirmationVersion: null };
}

async function prepareConfirmation(
  admin: AdminClient,
  configuration: WhatsAppConfiguration,
  booking: BookingForMessage,
  origin: string,
) {
  const response = await fetch(
    `${origin}/api/bookings/${booking.id}/confirmation?reuse=1`,
    {
      method: "POST",
      headers: { authorization: `Bearer ${configuration.cronSecret}` },
      cache: "no-store",
    },
  );
  const result = (await response.json().catch(() => ({}))) as {
    version?: number;
    filename?: string;
    error?: string;
  };
  if (!response.ok || !result.version || !result.filename) {
    throw new WhatsAppSendError(
      result.error || "The confirmation PDF could not be prepared.",
      {
        retryable: response.status >= 500,
        code: "CONFIRMATION_GENERATION_FAILED",
      },
    );
  }

  const { data: versionData, error: versionError } = await admin
    .from("confirmation_versions")
    .select("storage_path")
    .eq("booking_id", booking.id)
    .eq("version_number", result.version)
    .maybeSingle();
  if (versionError || !versionData) {
    throw new WhatsAppSendError(
      versionError?.message || "The confirmation file was not found.",
      { retryable: true, code: "CONFIRMATION_FILE_NOT_FOUND" },
    );
  }
  const { data: file, error: downloadError } = await admin.storage
    .from("confirmations")
    .download(versionData.storage_path);
  if (downloadError || !file) {
    throw new WhatsAppSendError(
      downloadError?.message || "The confirmation file could not be opened.",
      { retryable: true, code: "CONFIRMATION_DOWNLOAD_FAILED" },
    );
  }
  const mediaId = await uploadDocument(configuration, file, result.filename);
  return {
    version: result.version,
    filename: result.filename,
    mediaId,
  };
}

async function uploadDocument(
  configuration: WhatsAppConfiguration,
  file: Blob,
  filename: string,
) {
  const form = new FormData();
  form.set("messaging_product", "whatsapp");
  form.set("type", "application/pdf");
  form.set("file", file, filename);
  const response = await fetchMetaWithRetry(
    `https://graph.facebook.com/${configuration.graphVersion}/${configuration.phoneNumberId}/media`,
    {
      method: "POST",
      headers: { authorization: `Bearer ${configuration.accessToken}` },
      body: form,
    },
  );
  const result = (await response.json().catch(() => ({}))) as {
    id?: string;
  } & MetaErrorBody;
  if (!response.ok || !result.id) throw metaResponseError(response.status, result);
  return result.id;
}

async function sendTemplate(
  configuration: WhatsAppConfiguration,
  input: {
    recipient: string;
    templateName: string;
    components: Array<Record<string, unknown>>;
  },
) {
  const response = await fetchMetaWithRetry(
    `https://graph.facebook.com/${configuration.graphVersion}/${configuration.phoneNumberId}/messages`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${configuration.accessToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: input.recipient,
        type: "template",
        template: {
          name: input.templateName,
          language: { code: configuration.language },
          components: input.components,
        },
      }),
    },
  );
  const result = (await response.json().catch(() => ({}))) as {
    messages?: Array<{ id?: string }>;
  } & MetaErrorBody;
  const messageId = result.messages?.[0]?.id;
  if (!response.ok || !messageId) throw metaResponseError(response.status, result);
  return messageId;
}

async function fetchMetaWithRetry(url: string, init: RequestInit) {
  let lastResponse: Response | null = null;
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      lastResponse = await fetch(url, { ...init, cache: "no-store" });
      if (!isRetryableWhatsAppHttpStatus(lastResponse.status)) return lastResponse;
    } catch (caught) {
      lastError = caught;
    }
    if (attempt < 2) await delay(attempt === 0 ? 500 : 1500);
  }
  if (lastResponse) return lastResponse;
  throw new WhatsAppSendError(
    lastError instanceof Error ? lastError.message : "Meta could not be reached.",
    { retryable: true, code: "META_UNREACHABLE" },
  );
}

function metaResponseError(status: number, body: MetaErrorBody) {
  const code = body.error?.code ? String(body.error.code) : `HTTP_${status}`;
  return new WhatsAppSendError(
    body.error?.message || `WhatsApp returned HTTP ${status}.`,
    {
      retryable: isRetryableWhatsAppHttpStatus(status),
      code,
    },
  );
}

function textParameter(value: string) {
  return { type: "text", text: String(value || "—") };
}

function confirmationTemplateForBooking(
  configuration: WhatsAppConfiguration,
  booking: Pick<BookingForMessage, "created_at" | "checkin_date">,
) {
  return selectWhatsAppConfirmationTemplate({
    createdAt: booking.created_at,
    checkinDate: booking.checkin_date,
    regularTemplate: configuration.confirmationTemplate,
    lateTemplate: configuration.lateConfirmationTemplate,
  });
}

function delay(milliseconds: number) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function safeError(value: string) {
  return value.replace(/\s+/g, " ").trim().slice(0, 500);
}

async function flagStaleUndelivered(admin: AdminClient) {
  const threshold = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
  const { data: stale } = await admin
    .from("whatsapp_messages")
    .select("id, booking_id, kind, recipient_phone, template_name, status, scheduled_for, next_attempt_at, attempt_count, message_id, confirmation_version, last_error, sent_at")
    .eq("status", "sent")
    .is("last_error", null)
    .lt("sent_at", threshold)
    .limit(25);
  for (const job of (stale ?? []) as WhatsAppJob[]) {
    const message =
      "WhatsApp accepted this message, but it has not reached the guest's phone after two hours.";
    await admin
      .from("whatsapp_messages")
      .update({ last_error: message })
      .eq("id", job.id)
      .eq("status", "sent")
      .is("last_error", null);
    await createFailureNotification(admin, job, message);
  }
}

async function createFailureNotification(
  admin: AdminClient,
  job: Pick<WhatsAppJob, "booking_id" | "kind">,
  error: string,
) {
  const { data: booking } = await admin
    .from("bookings")
    .select("reference, created_by")
    .eq("id", job.booking_id)
    .maybeSingle();
  if (!booking) return;
  await admin.from("notification_events").insert({
    event_type: "whatsapp_delivery_attention",
    title: "WhatsApp delivery needs attention",
    message: `${booking.reference} · ${whatsappKindLabel(job.kind)} · ${safeError(error)}`,
    href: `/bookings/${job.booking_id}`,
    related_booking_id: job.booking_id,
    created_by: booking.created_by,
  });
}

export function verifyWhatsAppWebhookSignature(rawBody: string, signature: string | null) {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret || !signature?.startsWith("sha256=")) return false;
  const supplied = Buffer.from(signature.slice(7), "hex");
  const expected = Buffer.from(
    createHmac("sha256", secret).update(rawBody).digest("hex"),
    "hex",
  );
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export async function applyWhatsAppWebhook(payload: unknown) {
  const admin = getAdminSupabase();
  if (!admin) throw new Error("The production database is not configured.");
  const statuses = extractStatuses(payload);
  let updated = 0;
  for (const incoming of statuses) {
    const { data: current } = await admin
      .from("whatsapp_messages")
      .select("*")
      .eq("message_id", incoming.id)
      .maybeSingle();
    if (!current) continue;

    const currentStatus = current.status as WhatsAppDeliveryStatus;
    const nextStatus = mapMetaStatus(incoming.status);
    if (!nextStatus || statusRank(nextStatus) < statusRank(currentStatus)) continue;
    const at = incoming.timestamp
      ? new Date(Number(incoming.timestamp) * 1000).toISOString()
      : new Date().toISOString();
    const error = incoming.errors?.[0];
    const changes: Record<string, unknown> = { status: nextStatus };
    if (nextStatus === "sent") changes.sent_at = current.sent_at || at;
    if (nextStatus === "delivered") {
      changes.delivered_at = at;
      changes.last_error = null;
      changes.failure_code = null;
    }
    if (nextStatus === "read") {
      changes.read_at = at;
      changes.delivered_at = current.delivered_at || at;
      changes.last_error = null;
      changes.failure_code = null;
    }
    if (nextStatus === "failed") {
      changes.failed_at = at;
      changes.budget_period = null;
      changes.budget_reserved_inr = 0;
      changes.last_error = safeError(
        error?.message || error?.title || "WhatsApp reported a delivery failure.",
      );
      changes.failure_code = error?.code ? String(error.code) : "META_DELIVERY_FAILED";
    }
    await admin.from("whatsapp_messages").update(changes).eq("id", current.id);
    if (nextStatus === "failed") {
      await createFailureNotification(
        admin,
        current as WhatsAppJob,
        String(changes.last_error),
      );
    }
    updated += 1;
  }
  return { received: statuses.length, updated };
}

function extractStatuses(payload: unknown) {
  const output: Array<{
    id: string;
    status: string;
    timestamp?: string;
    errors?: Array<{ code?: number; title?: string; message?: string }>;
  }> = [];
  if (!payload || typeof payload !== "object") return output;
  const entries = (payload as { entry?: unknown[] }).entry;
  if (!Array.isArray(entries)) return output;
  for (const entry of entries) {
    const changes =
      entry && typeof entry === "object"
        ? (entry as { changes?: unknown[] }).changes
        : undefined;
    if (!Array.isArray(changes)) continue;
    for (const change of changes) {
      const value =
        change && typeof change === "object"
          ? (change as { value?: { statuses?: unknown[] } }).value
          : undefined;
      if (!Array.isArray(value?.statuses)) continue;
      for (const status of value.statuses) {
        if (
          status &&
          typeof status === "object" &&
          typeof (status as { id?: unknown }).id === "string" &&
          typeof (status as { status?: unknown }).status === "string"
        ) {
          output.push(status as (typeof output)[number]);
        }
      }
    }
  }
  return output;
}

function mapMetaStatus(status: string): WhatsAppDeliveryStatus | null {
  if (["sent", "delivered", "read", "failed"].includes(status)) {
    return status as WhatsAppDeliveryStatus;
  }
  return null;
}

function statusRank(status: WhatsAppDeliveryStatus) {
  const ranks: Record<WhatsAppDeliveryStatus, number> = {
    pending: 0,
    processing: 1,
    retry: 1,
    budget_paused: 1,
    sent: 2,
    delivered: 3,
    read: 4,
    failed: 5,
    skipped: 5,
  };
  return ranks[status];
}
