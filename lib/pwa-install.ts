export type PwaInstallPlatform = "ios" | "android" | "other";

const DISMISSAL_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

export function detectPwaInstallPlatform(
  userAgent: string,
  platform = "",
  maxTouchPoints = 0,
): PwaInstallPlatform {
  const normalizedAgent = userAgent.toLowerCase();
  const normalizedPlatform = platform.toLowerCase();
  const iPadDesktopMode =
    (normalizedAgent.includes("macintosh") || normalizedPlatform.includes("mac"))
    && maxTouchPoints > 1;

  if (/iphone|ipad|ipod/.test(normalizedAgent) || iPadDesktopMode) return "ios";
  if (normalizedAgent.includes("android")) return "android";
  return "other";
}

export function shouldShowInstallPrompt({
  dismissedAt,
  forced,
  isPublicPage,
  isStandalone,
  platform,
  now = Date.now(),
}: {
  dismissedAt: string | null;
  forced: boolean;
  isPublicPage: boolean;
  isStandalone: boolean;
  platform: PwaInstallPlatform;
  now?: number;
}) {
  if (isStandalone || isPublicPage) return false;
  if (forced) return true;
  if (platform === "other") return false;

  const dismissedTimestamp = dismissedAt ? Number(dismissedAt) : 0;
  return !dismissedTimestamp || now - dismissedTimestamp >= DISMISSAL_WINDOW_MS;
}
