export type ConfirmationResult = {
  version: number;
  url: string;
};

export async function requestBookingConfirmation(bookingId: string): Promise<ConfirmationResult> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 30_000);

  try {
    const response = await fetch(`/api/bookings/${bookingId}/confirmation`, {
      method: "POST",
      signal: controller.signal,
    });
    const raw = await response.text();
    let result: Partial<ConfirmationResult> & { error?: string } = {};

    try {
      result = raw ? JSON.parse(raw) : {};
    } catch {
      // The server should return JSON, but a platform error page must not trap the UI in a loading state.
    }

    if (!response.ok || !result.url || !result.version) {
      throw new Error(result.error || "Confirmation generation failed. Please try again.");
    }

    return { version: result.version, url: result.url };
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new Error("Confirmation generation took too long. Please try again.");
    }
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
}

export function openPreparingConfirmationWindow() {
  const popup = window.open("about:blank", "_blank");
  if (!popup) return null;
  popup.opener = null;
  popup.document.title = "Preparing booking confirmation…";
  popup.document.body.style.cssText =
    "margin:0;display:grid;place-items:center;min-height:100vh;background:#f6f2e9;color:#1f1d1a;font:16px system-ui,sans-serif";
  popup.document.body.textContent = "Preparing your Samara booking confirmation…";
  return popup;
}
