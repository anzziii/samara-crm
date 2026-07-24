"use client";

import { useState } from "react";
import { formatDisplayDate, maskDisplayDate, parseDisplayDate } from "@/lib/date-input";

export function DateInput({
  value,
  onChange,
  ariaLabel,
  required = false,
}: {
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  required?: boolean;
}) {
  const [draft, setDraft] = useState(() => ({
    sourceValue: value,
    displayValue: formatDisplayDate(value),
  }));
  const displayValue = draft.sourceValue === value
    ? draft.displayValue
    : formatDisplayDate(value);

  return (
    <input
      type="text"
      inputMode="numeric"
      autoComplete="off"
      maxLength={10}
      placeholder="DD/MM/YYYY"
      aria-label={ariaLabel}
      required={required}
      value={displayValue}
      onChange={(event) => {
        const nextDisplayValue = maskDisplayDate(event.target.value);
        const nextValue = parseDisplayDate(nextDisplayValue);
        setDraft({
          sourceValue: nextValue ?? value,
          displayValue: nextDisplayValue,
        });
        if (nextValue) onChange(nextValue);
      }}
      onBlur={() => setDraft({ sourceValue: value, displayValue: formatDisplayDate(value) })}
    />
  );
}
