"use client";

import { ImageDown, LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";

type AvailabilityStatus = "Available" | "Sold" | "Blocked";

type AvailabilityPngShareProps = {
  rangeKey: string;
  rangeLabel: string;
  today: string;
  units: string[];
  rows: Array<{
    date: string;
    day: string;
    weekday: string;
    type: string | null;
    statuses: AvailabilityStatus[];
  }>;
};

const palette = {
  primary: "#17643d",
  primaryDark: "#104c2e",
  ink: "#17211b",
  muted: "#667168",
  background: "#f7f3ea",
  surface: "#ffffff",
  border: "#d9d3c6",
  availableBg: "#e9f4eb",
  availableText: "#17643d",
  soldBg: "#fae8e3",
  soldText: "#963d31",
  blockedBg: "#fff2d2",
  blockedText: "#866017",
};

export function AvailabilityPngShare({
  rangeKey,
  rangeLabel,
  today,
  units,
  rows,
}: AvailabilityPngShareProps) {
  const [prepared, setPrepared] = useState<{ rangeKey: string; file: File } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const file = prepared?.rangeKey === rangeKey ? prepared.file : null;

  useEffect(() => {
    let cancelled = false;

    void createAvailabilityPng({ rangeLabel, today, units, rows })
      .then((blob) => {
        if (cancelled) return;
        setPrepared({
          rangeKey,
          file: new File(
            [blob],
            `Samara-Availability-${rangeKey}.png`,
            { type: "image/png" },
          ),
        });
      })
      .catch(() => {
        if (!cancelled) setMessage("PNG could not be prepared.");
      });

    return () => {
      cancelled = true;
    };
  }, [rangeKey, rangeLabel, rows, today, units]);

  async function shareOrDownload() {
    if (!file) return;
    setBusy(true);
    setMessage("");

    try {
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] });
        setMessage("Next 31 days availability shared.");
      } else {
        downloadFile(file);
        setMessage("Next 31 days availability PNG downloaded.");
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        setBusy(false);
        return;
      }
      downloadFile(file);
      setMessage("Sharing was unavailable, so the PNG was downloaded.");
    }

    setBusy(false);
  }

  return (
    <div className="availability-share-action">
      <button
        className="button button-secondary"
        type="button"
        onClick={shareOrDownload}
        disabled={!file || busy}
      >
        {!file || busy
          ? <LoaderCircle className="spin" size={17} />
          : <ImageDown size={17} />}
        Share next 31 days
      </button>
      {message && <span className="availability-share-message" role="status">{message}</span>}
    </div>
  );
}

async function createAvailabilityPng({
  rangeLabel,
  today,
  units,
  rows,
}: Omit<AvailabilityPngShareProps, "rangeKey">) {
  const width = 1600;
  const margin = 58;
  const headerHeight = 156;
  const tableHeaderHeight = 66;
  const monthDividerHeight = 44;
  const rowHeight = 52;
  const footerHeight = 104;
  const dateWidth = 220;
  const typeWidth = 190;
  const tableWidth = width - margin * 2;
  const unitWidth = (tableWidth - dateWidth - typeWidth) / Math.max(units.length, 1);
  const tableY = margin + headerHeight;
  const monthCount = rows.reduce(
    (count, row, index) =>
      index === 0 || row.date.slice(0, 7) !== rows[index - 1].date.slice(0, 7)
        ? count + 1
        : count,
    0,
  );
  const height = tableY + tableHeaderHeight + monthCount * monthDividerHeight + rows.length * rowHeight + footerHeight + margin;
  const generatedAt = new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date());

  const headerCells = [
    svgText("DATE", margin + 24, tableY + 43, 21, palette.surface, 800),
    ...units.map((unit, index) =>
      svgText(
        unit.toUpperCase(),
        margin + dateWidth + unitWidth * index + unitWidth / 2,
        tableY + 43,
        21,
        palette.surface,
        800,
        "middle",
      ),
    ),
    svgText("GUEST TYPE", width - margin - typeWidth / 2, tableY + 43, 21, palette.surface, 800, "middle"),
  ].join("");

  let bodyY = tableY + tableHeaderHeight;
  let previousMonth = "";
  let bodyRows = "";
  rows.forEach((row, rowIndex) => {
    const rowMonth = row.date.slice(0, 7);
    if (rowMonth !== previousMonth) {
      const dividerLabel = new Intl.DateTimeFormat("en", {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }).format(new Date(`${rowMonth}-01T00:00:00Z`));
      bodyRows += [
        `<rect x="${margin}" y="${bodyY}" width="${tableWidth}" height="${monthDividerHeight}" fill="#e4eee7"/>`,
        svgText(dividerLabel.toUpperCase(), margin + 22, bodyY + 29, 18, palette.primaryDark, 800),
      ].join("");
      bodyY += monthDividerHeight;
      previousMonth = rowMonth;
    }

    const y = bodyY;
    const rowFill = rowIndex % 2 === 0 ? palette.surface : "#fbfaf7";
    const isToday = row.date === today;
    const dateX = margin;
    const typeX = margin + dateWidth + unitWidth * units.length;
    const monthShort = new Intl.DateTimeFormat("en", {
      month: "short",
      timeZone: "UTC",
    }).format(new Date(`${row.date}T00:00:00Z`));
    const dateLabel = `${row.day} ${monthShort.toUpperCase()} · ${row.weekday.toUpperCase()}`;

    bodyRows += [
      `<rect x="${margin}" y="${y}" width="${tableWidth}" height="${rowHeight}" fill="${rowFill}"/>`,
      isToday
        ? `<rect x="${margin + 2}" y="${y + 2}" width="${tableWidth - 4}" height="${rowHeight - 4}" rx="6" fill="none" stroke="${palette.primary}" stroke-width="4"/>`
        : "",
      svgText(dateLabel, dateX + 22, y + 34, 20, isToday ? palette.primary : palette.ink, isToday ? 800 : 650),
      ...row.statuses.map((status, unitIndex) => {
        const x = margin + dateWidth + unitWidth * unitIndex;
        const style = statusStyle(status);
        return [
          `<rect x="${x + 8}" y="${y + 7}" width="${unitWidth - 16}" height="${rowHeight - 14}" rx="8" fill="${style.background}"/>`,
          svgText(status, x + unitWidth / 2, y + 33, 18, style.text, 750, "middle"),
        ].join("");
      }),
      row.type
        ? [
            `<rect x="${typeX + 20}" y="${y + 9}" width="${typeWidth - 40}" height="${rowHeight - 18}" rx="17" fill="${palette.primary}" fill-opacity="0.1"/>`,
            svgText(row.type, typeX + typeWidth / 2, y + 33, 17, palette.primary, 800, "middle"),
          ].join("")
        : svgText("—", typeX + typeWidth / 2, y + 33, 18, palette.muted, 600, "middle"),
      `<line x1="${margin}" y1="${y + rowHeight}" x2="${width - margin}" y2="${y + rowHeight}" stroke="${palette.border}" stroke-width="1"/>`,
    ].join("");
    bodyY += rowHeight;
  });

  const tableBottom = bodyY;
  const legendY = tableBottom + 58;
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect width="${width}" height="${height}" fill="${palette.background}"/>`,
    `<rect x="${margin}" y="${margin}" width="${tableWidth}" height="${height - margin * 2}" rx="22" fill="${palette.surface}" stroke="${palette.border}" stroke-width="2"/>`,
    `<rect x="${margin}" y="${margin}" width="${tableWidth}" height="${headerHeight}" rx="22" fill="${palette.primaryDark}"/>`,
    `<rect x="${margin}" y="${margin + headerHeight - 22}" width="${tableWidth}" height="22" fill="${palette.primaryDark}"/>`,
    svgText("SAMARA", margin + 38, margin + 65, 46, palette.surface, 800),
    svgText("NEXT 31 DAYS AVAILABILITY", margin + 40, margin + 106, 18, "#cfe4d7", 800),
    svgText(rangeLabel, width - margin - 38, margin + 67, 34, palette.surface, 800, "end"),
    svgText(`Snapshot generated ${generatedAt} IST`, width - margin - 38, margin + 106, 17, "#cfe4d7", 600, "end"),
    `<rect x="${margin}" y="${tableY}" width="${tableWidth}" height="${tableHeaderHeight}" fill="${palette.primary}"/>`,
    headerCells,
    bodyRows,
    legendItem(margin + 28, legendY, "Available", palette.availableBg, palette.availableText),
    legendItem(margin + 235, legendY, "Sold", palette.soldBg, palette.soldText),
    legendItem(margin + 380, legendY, "Blocked", palette.blockedBg, palette.blockedText),
    svgText("Availability can change after this image is shared. Verify the live link before confirming.", width - margin - 28, legendY + 8, 17, palette.muted, 600, "end"),
    "</svg>",
  ].join("");

  return svgToPng(svg, width, height);
}

function statusStyle(status: AvailabilityStatus) {
  if (status === "Sold") return { background: palette.soldBg, text: palette.soldText };
  if (status === "Blocked") return { background: palette.blockedBg, text: palette.blockedText };
  return { background: palette.availableBg, text: palette.availableText };
}

function svgText(
  value: string,
  x: number,
  y: number,
  size: number,
  fill: string,
  weight: number,
  anchor: "start" | "middle" | "end" = "start",
) {
  return `<text x="${x}" y="${y}" fill="${fill}" font-family="Arial, Helvetica, sans-serif" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}">${escapeXml(value)}</text>`;
}

function legendItem(x: number, y: number, label: string, background: string, text: string) {
  return [
    `<rect x="${x}" y="${y - 21}" width="32" height="32" rx="8" fill="${background}"/>`,
    svgText(label, x + 44, y + 4, 18, text, 750),
  ].join("");
}

function escapeXml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

async function svgToPng(svg: string, width: number, height: number) {
  const svgUrl = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const image = new Image();
    image.decoding = "async";
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("Could not render availability image."));
      image.src = svgUrl;
    });
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is unavailable.");
    context.drawImage(image, 0, 0, width, height);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => blob ? resolve(blob) : reject(new Error("Could not create PNG.")),
        "image/png",
        0.94,
      );
    });
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

function downloadFile(file: File) {
  const url = URL.createObjectURL(file);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = file.name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
