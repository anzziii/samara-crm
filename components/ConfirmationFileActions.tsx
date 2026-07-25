"use client";

import { useEffect, useState } from "react";
import { Download, Eye, LoaderCircle, Share2 } from "lucide-react";
import type { ConfirmationResult } from "@/lib/confirmation-client";

export function ConfirmationFileActions({
  confirmation,
  bookingReference,
  onMessage,
}: {
  confirmation: ConfirmationResult;
  bookingReference: string;
  onMessage?: (message: string, isError?: boolean) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [sharing, setSharing] = useState(false);
  const [preparationError, setPreparationError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    void fetch(confirmation.url, {
      credentials: "same-origin",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Unable to prepare the PDF file.");
        const blob = await response.blob();
        return new File([blob], confirmation.filename, { type: "application/pdf" });
      })
      .then((nextFile) => setFile(nextFile))
      .catch((error) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setPreparationError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [confirmation]);

  function downloadFile() {
    if (!file) {
      window.location.assign(downloadUrl(confirmation.url));
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = confirmation.filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1_000);
    onMessage?.("PDF saved to your downloads.");
  }

  async function shareFile() {
    if (!file) {
      downloadFile();
      return;
    }

    const shareData: ShareData = {
      title: `${bookingReference} booking confirmation`,
      files: [file],
    };
    const canShareFile = Boolean(navigator.share)
      && typeof navigator.canShare === "function"
      && navigator.canShare(shareData);

    if (!canShareFile) {
      downloadFile();
      return;
    }

    setSharing(true);
    try {
      await navigator.share(shareData);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        onMessage?.("Sharing failed on this device. Use Download PDF instead.", true);
      }
    } finally {
      setSharing(false);
    }
  }

  return (
    <div className="confirmation-file-actions" aria-label="Confirmation PDF actions">
      <button className="button button-primary" type="button" onClick={shareFile} disabled={loading || sharing}>
        {loading || sharing ? <LoaderCircle className="spin" size={18} /> : <Share2 size={18} />}
        {loading ? "Preparing file…" : sharing ? "Opening share…" : "Share / save PDF"}
      </button>
      <button className="button button-secondary" type="button" onClick={downloadFile}>
        <Download size={18} /> Download PDF
      </button>
      <a className="button button-quiet" href={confirmation.url} target="_blank" rel="noreferrer">
        <Eye size={18} /> Preview PDF
      </a>
      <small>
        {preparationError
          ? "Automatic sharing is unavailable here. Download or preview the PDF instead."
          : "On iPhone, choose “Save to Files” from the Share / save menu."}
      </small>
    </div>
  );
}

function downloadUrl(url: string) {
  return `${url}${url.includes("?") ? "&" : "?"}download=1`;
}
