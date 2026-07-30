import assert from "node:assert/strict";
import test from "node:test";
import {
  detectPwaInstallPlatform,
  shouldShowInstallPrompt,
} from "../lib/pwa-install.ts";

test("install platform detection covers Android, iPhone and iPad desktop mode", () => {
  assert.equal(
    detectPwaInstallPlatform("Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36"),
    "android",
  );
  assert.equal(
    detectPwaInstallPlatform("Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)"),
    "ios",
  );
  assert.equal(
    detectPwaInstallPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)", "MacIntel", 5),
    "ios",
  );
});

test("install prompt respects installed state, public pages and recent dismissal", () => {
  const now = Date.UTC(2026, 6, 30);
  assert.equal(shouldShowInstallPrompt({
    dismissedAt: null,
    forced: false,
    isPublicPage: false,
    isStandalone: false,
    platform: "ios",
    now,
  }), true);
  assert.equal(shouldShowInstallPrompt({
    dismissedAt: String(now - 2 * 24 * 60 * 60 * 1000),
    forced: false,
    isPublicPage: false,
    isStandalone: false,
    platform: "android",
    now,
  }), false);
  assert.equal(shouldShowInstallPrompt({
    dismissedAt: null,
    forced: true,
    isPublicPage: false,
    isStandalone: true,
    platform: "android",
    now,
  }), false);
  assert.equal(shouldShowInstallPrompt({
    dismissedAt: null,
    forced: true,
    isPublicPage: true,
    isStandalone: false,
    platform: "ios",
    now,
  }), false);
});

test("install links can force the prompt after a prior dismissal", () => {
  const now = Date.UTC(2026, 6, 30);
  assert.equal(shouldShowInstallPrompt({
    dismissedAt: String(now),
    forced: true,
    isPublicPage: false,
    isStandalone: false,
    platform: "other",
    now,
  }), true);
});
