export type ConfirmationResult = {
  version: number;
  url: string;
  filename: string;
};

export async function requestBookingConfirmation(
  bookingId: string,
  options: { force?: boolean } = {},
): Promise<ConfirmationResult> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 30_000);

  try {
    const query = options.force ? "" : "?reuse=1";
    const response = await fetch(`/api/bookings/${bookingId}/confirmation${query}`, {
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

    if (!response.ok || !result.url || !result.version || !result.filename) {
      throw new Error(result.error || "Confirmation generation failed. Please try again.");
    }

    return { version: result.version, url: result.url, filename: result.filename };
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new Error("Confirmation generation took too long. Please try again.");
    }
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
}
