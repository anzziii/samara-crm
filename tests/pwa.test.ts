import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const manifestPath = new URL("../public/brand/code/manifest.webmanifest", import.meta.url);
const serviceWorkerPath = new URL("../public/sw.js", import.meta.url);

test("PWA manifest supports installed iPhone and Android experiences", async () => {
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.scope, "/");
  assert.equal(manifest.start_url, "/");
  assert.equal(manifest.icons.some((icon: { purpose?: string }) => icon.purpose === "maskable"), true);
  assert.equal(manifest.icons.some((icon: { sizes?: string }) => icon.sizes === "512x512"), true);
});

test("offline cache remains private, read-only, and survives static worker upgrades", async () => {
  const worker = await readFile(serviceWorkerPath, "utf8");
  assert.match(worker, /const PRIVATE_CACHE = "samara-private-v4"/);
  assert.match(worker, /CACHE_PRIVATE_ROUTES/);
  assert.match(worker, /CLEAR_PRIVATE_CACHE/);
  assert.match(worker, /cacheLinkedAssets/);
  assert.match(worker, /request\.method !== "GET"/);
  assert.doesNotMatch(worker, /backgroundSync|mutationQueue|queueMutation/);
});
