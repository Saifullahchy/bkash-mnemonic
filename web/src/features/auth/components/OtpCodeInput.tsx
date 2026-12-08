"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import { OTP_LENGTH, toEnglishDigits } from "../schemas";

interface OtpCodeInputProps {
  id: string;
  value: string;
  onChange: (code: string) => void;
  /** Called once all digits are in (typed, pasted, or filled in from the SMS). */
  onComplete: (code: string) => void;
  invalid: boolean;
  /** While the code is being checked: no edits, but the field keeps focus. */
  busy?: boolean;
  describedBy?: string;
}

/**
 * The login code as six boxes. It is one real text field stretched over the boxes
 * (its own text is invisible; the boxes show the digits). A single field is what phones
 * need: the keyboard's "From Messages" / SMS-code suggestion and a paste both deliver the
 * whole code at once, which separate one-digit fields would cut to the first digit.
 */
export function OtpCodeInput({
  id,
  value,
  onChange,
  onComplete,
  invalid,
  busy,
  describedBy,
}: OtpCodeInputProps) {
  const [focused, setFocused] = useState(false);
  // The box the next digit goes into; with all six in, the last one stays marked.
  const active = Math.min(value.length, OTP_LENGTH - 1);

  return (
    <div className="relative">
      <div aria-hidden className="flex justify-between gap-2">
        {Array.from({ length: OTP_LENGTH }, (_, index) => (
          <span
            key={index}
            className={cn(
              "grid h-[52px] min-w-0 flex-1 place-items-center rounded-xl border border-[#eae3e6] bg-[#f7f5f6] text-[22px] leading-none font-extrabold text-[#21181c] transition-colors",
              value[index] && "border-[#e2136e]/45 bg-white",
              focused && index === active && "border-[#e2136e] bg-white shadow-[0_0_0_3px_#fce7f1]",
              invalid && "border-red-500",
            )}
          >
            {value[index] ??
              (focused && index === active ? (
                <span className="h-6 w-0.5 rounded-full bg-[#e2136e] motion-safe:animate-pulse" />
              ) : null)}
          </span>
        ))}
      </div>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        // Lets iOS and Android offer the code from the SMS above the keyboard.
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={OTP_LENGTH}
        autoFocus
        readOnly={busy}
        value={value}
        onChange={(e) => {
          const next = toEnglishDigits(e.target.value).slice(0, OTP_LENGTH);
          onChange(next);
          if (next.length === OTP_LENGTH && next !== value) onComplete(next);
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        // Keep the caret at the end, so typing and backspace always act on the last box.
        onSelect={(e) => {
          const end = e.currentTarget.value.length;
          e.currentTarget.setSelectionRange(end, end);
        }}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        // Invisible but real (not display:none / opacity:0, which autofill can skip).
        // 16px: iPhones zoom the page into any text field smaller than that.
        className="absolute inset-0 size-full cursor-text rounded-xl bg-transparent text-base text-transparent caret-transparent outline-none selection:bg-transparent"
      />
    </div>
  );
}
