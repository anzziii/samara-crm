"use client";

import { Maximize2, Minimize2 } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

type SheetSize = {
  width: number;
  height: number;
};

export function FitSheet({
  children,
  label,
  defaultFit = true,
  hint,
}: {
  children: ReactNode;
  label: string;
  defaultFit?: boolean;
  hint?: string;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [isFit, setIsFit] = useState(defaultFit);
  const [sheetSize, setSheetSize] = useState<SheetSize>({ width: 0, height: 0 });
  const [scale, setScale] = useState(1);

  const measureAndFit = useCallback(() => {
    const viewport = viewportRef.current;
    const content = contentRef.current;
    if (!viewport || !content) return;

    const width = Math.max(content.scrollWidth, content.getBoundingClientRect().width);
    const height = Math.max(content.scrollHeight, content.getBoundingClientRect().height);
    const nextScale = Math.min(1, viewport.clientWidth / width);
    setSheetSize({ width, height });
    setScale(nextScale);
  }, []);

  useLayoutEffect(() => {
    if (isFit) measureAndFit();
  }, [children, isFit, measureAndFit]);

  useEffect(() => {
    if (!isFit || !viewportRef.current) return;
    const observer = new ResizeObserver(measureAndFit);
    observer.observe(viewportRef.current);
    return () => observer.disconnect();
  }, [isFit, measureAndFit]);

  const fitted = isFit && sheetSize.width > 0;

  return (
    <section className="fit-sheet">
      <div className="fit-sheet-controls">
        <p className="fit-sheet-hint">{hint || label}<span>{isFit ? "Full-sheet overview. Choose Actual size for larger text." : "Larger text. Swipe across to see every column."}</span></p>
        <div className="sheet-view-switch" role="group" aria-label="Sheet view">
          <button
            type="button"
            className="fit-sheet-button"
            aria-pressed={isFit}
            onClick={() => setIsFit(true)}
          >
            <Minimize2 size={16} aria-hidden="true" /> Fit sheet
          </button>
          <button
            type="button"
            className="fit-sheet-button"
            aria-pressed={!isFit}
            onClick={() => setIsFit(false)}
          >
            <Maximize2 size={16} aria-hidden="true" /> Actual size
          </button>
        </div>
      </div>
      <div
        ref={viewportRef}
        className={`fit-sheet-viewport${fitted ? " is-fit" : ""}`}
        aria-label={label}
      >
        <div
          className="fit-sheet-sizer"
          style={fitted ? { width: sheetSize.width * scale, height: sheetSize.height * scale } : undefined}
        >
          <div
            ref={contentRef}
            className="fit-sheet-content"
            style={fitted ? {
              position: "absolute",
              width: sheetSize.width,
              transform: `scale(${scale})`,
              transformOrigin: "top left",
            } : undefined}
          >
            {children}
          </div>
        </div>
      </div>
    </section>
  );
}
