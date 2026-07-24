"use client";

import { useState } from "react";
import { CalendarDays } from "lucide-react";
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
    <div className="date-input-shell">
      <input
        className="date-display-input"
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
      <CalendarDays className="date-picker-icon" size={18} aria-hidden="true" />
      <input
        className="date-picker-native"
        type="date"
        value={value}
        aria-label={`${ariaLabel} calendar picker`}
        tabIndex={0}
        onChange={(event) => {
          const nextValue = event.target.value;
          if (!nextValue) return;
          setDraft({
            sourceValue: nextValue,
            displayValue: formatDisplayDate(nextValue),
          });
          onChange(nextValue);
        }}
      />
    </div>
  );
}
