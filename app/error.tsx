"use client";

import { useEffect } from "react";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    void fetch("/api/client-errors", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: error.message, digest: error.digest, path: window.location.pathname }),
    });
  }, [error]);
  return (
    <main className="center-page" id="main-content">
      <p className="eyebrow">Something went wrong</p>
      <h1>This page could not finish loading.</h1>
      <p className="muted">Your data has not been changed. The error was logged for review.</p>
      <button type="button" className="button button-primary" onClick={reset}>Try again</button>
    </main>
  );
}
