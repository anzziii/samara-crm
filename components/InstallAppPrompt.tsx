"use client";

import {
  Check,
  Download,
  MoreVertical,
  Share,
  Smartphone,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  detectPwaInstallPlatform,
  shouldShowInstallPrompt,
  type PwaInstallPlatform,
} from "@/lib/pwa-install";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

const DISMISSED_KEY = "samara-install-prompt-dismissed";

export function InstallAppPrompt() {
  const [open, setOpen] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [platform, setPlatform] = useState<PwaInstallPlatform>("android");
  const [nativePrompt, setNativePrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const detectedPlatform = detectPwaInstallPlatform(
      navigator.userAgent,
      navigator.platform,
      navigator.maxTouchPoints,
    );
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches
      || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    const params = new URLSearchParams(window.location.search);
    const forced = params.get("install") === "1";
    const publicPage = window.location.pathname.startsWith("/public/");

    const setupTimer = window.setTimeout(() => {
      setPlatform(detectedPlatform === "other" ? "android" : detectedPlatform);
      setInstalled(standalone);
    }, 0);

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setNativePrompt(event as BeforeInstallPromptEvent);
      if (detectedPlatform === "android") setPlatform("android");
    };
    const handleInstalled = () => {
      setInstalled(true);
      setOpen(false);
      localStorage.removeItem(DISMISSED_KEY);
    };
    const handleManualOpen = () => {
      setOpen(true);
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") closePrompt();
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleInstalled);
    window.addEventListener("samara-open-install-prompt", handleManualOpen);
    window.addEventListener("keydown", handleEscape);

    const timer = window.setTimeout(() => {
      if (
        shouldShowInstallPrompt({
          dismissedAt: localStorage.getItem(DISMISSED_KEY),
          forced,
          isPublicPage: publicPage,
          isStandalone: standalone,
          platform: detectedPlatform,
        })
      ) {
        setOpen(true);
      }
    }, 1100);

    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(setupTimer);
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleInstalled);
      window.removeEventListener("samara-open-install-prompt", handleManualOpen);
      window.removeEventListener("keydown", handleEscape);
      document.body.classList.remove("install-prompt-open");
    };
  }, []);

  useEffect(() => {
    document.body.classList.toggle("install-prompt-open", open);
    if (open) window.setTimeout(() => closeButtonRef.current?.focus(), 0);
    return () => document.body.classList.remove("install-prompt-open");
  }, [open]);

  function closePrompt() {
    localStorage.setItem(DISMISSED_KEY, String(Date.now()));
    setOpen(false);
  }

  async function installAndroidApp() {
    if (!nativePrompt) return;
    await nativePrompt.prompt();
    const choice = await nativePrompt.userChoice;
    setNativePrompt(null);
    if (choice.outcome === "accepted") {
      setInstalled(true);
      setOpen(false);
      localStorage.removeItem(DISMISSED_KEY);
    } else {
      closePrompt();
    }
  }

  if (!open) return null;

  return (
    <div className="install-prompt-backdrop" role="presentation" onMouseDown={closePrompt}>
      <section
        className="install-prompt-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="install-prompt-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <button
          ref={closeButtonRef}
          type="button"
          className="install-prompt-close"
          aria-label="Close installation instructions"
          onClick={closePrompt}
        >
          <X size={20} />
        </button>

        <div className="install-prompt-brand">
          <img src="/brand/app-icons/android-chrome-192x192.png" alt="" />
          <div>
            <p className="eyebrow">Samara CRM</p>
            <h2 id="install-prompt-title">{installed ? "Samara is already installed" : "Install Samara on this device"}</h2>
          </div>
        </div>

        {installed ? (
          <div className="install-complete-message" role="status">
            <Check size={21} />
            <p>You can open Samara directly from your Home Screen or app launcher.</p>
          </div>
        ) : (
          <>
            <p className="install-prompt-intro">
              Use Samara like a normal app—with its own icon, full-screen layout, notifications, and locally saved offline pages.
            </p>

            <div className="install-platform-tabs" role="tablist" aria-label="Choose your device">
              <button
                type="button"
                role="tab"
                aria-selected={platform === "ios"}
                className={platform === "ios" ? "active" : ""}
                onClick={() => setPlatform("ios")}
              >
                iPhone / iPad
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={platform === "android"}
                className={platform === "android" ? "active" : ""}
                onClick={() => setPlatform("android")}
              >
                Android
              </button>
            </div>

            {platform === "ios" ? <IosInstructions /> : <AndroidInstructions nativeInstall={Boolean(nativePrompt)} />}
          </>
        )}

        <div className="install-prompt-actions">
          {!installed && platform === "android" && nativePrompt ? (
            <button type="button" className="button button-primary" onClick={installAndroidApp}>
              <Download size={18} />
              Install Samara
            </button>
          ) : (
            <button type="button" className="button button-primary" onClick={closePrompt}>
              {installed ? "Done" : "Got it"}
            </button>
          )}
          {!installed && (
            <button type="button" className="button button-secondary" onClick={closePrompt}>
              Not now
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

function IosInstructions() {
  return (
    <ol className="install-steps">
      <li>
        <span><Share size={19} aria-hidden="true" /></span>
        <div><strong>Open the Share menu</strong><p>Tap the Share button in your browser toolbar.</p></div>
      </li>
      <li>
        <span><Smartphone size={19} aria-hidden="true" /></span>
        <div><strong>Choose “Add to Home Screen”</strong><p>Scroll through the Share menu if it is not immediately visible.</p></div>
      </li>
      <li>
        <span><Check size={19} aria-hidden="true" /></span>
        <div><strong>Tap “Add”</strong><p>The Samara icon will appear on your Home Screen.</p></div>
      </li>
    </ol>
  );
}

function AndroidInstructions({ nativeInstall }: { nativeInstall: boolean }) {
  return (
    <ol className="install-steps">
      <li>
        <span>{nativeInstall ? <Download size={19} aria-hidden="true" /> : <MoreVertical size={19} aria-hidden="true" />}</span>
        <div>
          <strong>{nativeInstall ? "Tap “Install Samara” below" : "Open your browser menu"}</strong>
          <p>{nativeInstall ? "Android will show the secure system installation prompt." : "Tap the menu button in Chrome, Edge, or your Android browser."}</p>
        </div>
      </li>
      <li>
        <span><Smartphone size={19} aria-hidden="true" /></span>
        <div><strong>Choose “Install app”</strong><p>Some browsers call this “Add to Home screen”.</p></div>
      </li>
      <li>
        <span><Check size={19} aria-hidden="true" /></span>
        <div><strong>Confirm installation</strong><p>Samara will appear in your app launcher and on your Home Screen.</p></div>
      </li>
    </ol>
  );
}
