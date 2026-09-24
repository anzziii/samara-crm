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
  }, [isFit, measureAndFit]);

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
        <p className="fit-sheet-hint">{hint || label}<span>{isFit ? "Overview · choose Actual size for easier reading." : "Actual size · swipe horizontally to see every column."}</span></p>
        <button
          type="button"
          className="button button-secondary fit-sheet-button"
          aria-pressed={!isFit}
          aria-label={isFit ? "Switch to actual size view" : "Fit the full sheet to the screen"}
          onClick={() => setIsFit((current) => !current)}
        >
          {isFit ? <Maximize2 size={16} /> : <Minimize2 size={16} />}
          {isFit ? "Actual size" : "Fit sheet"}
        </button>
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
