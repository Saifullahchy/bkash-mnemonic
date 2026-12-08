import { z } from "zod";
import type { Dictionary } from "@/lib/i18n/dictionaries";

/** Bangladeshi mobile: 11 digits, 01 + operator digit 3-9 (e.g. 01712345678). */
export const BD_PHONE_REGEX = /^01[3-9]\d{8}$/;

const BANGLA_ZERO = "০".charCodeAt(0);

/** Digits only, with Bangla digits (০১২…) read as their English equivalents. */
export function toEnglishDigits(input: string): string {
  return input
    .replace(/[০-৯]/g, (digit) => String(digit.charCodeAt(0) - BANGLA_ZERO))
    .replace(/[^\d]/g, "");
}

export const OTP_LENGTH = 6;

/**
 * Strips spaces/dashes and a leading +88 / 88 so users can paste any format;
 * Bangla digits (০১৭…) are read as their English equivalents.
 */
export function normalizeBdPhone(input: string): string {
  const digits = toEnglishDigits(input);
  return digits.startsWith("880") ? digits.slice(2) : digits;
}

/** The login form's rules, with error messages in the visitor's language (`t.login`). */
export function createPhoneLoginSchema(
  messages: Pick<Dictionary["login"], "phoneRequired" | "phoneInvalid" | "termsRequired">,
) {
  return z.object({
    phone: z
      .string()
      .trim()
      .min(1, messages.phoneRequired)
      .transform(normalizeBdPhone)
      .refine((value) => BD_PHONE_REGEX.test(value), messages.phoneInvalid),
    acceptedTerms: z.boolean().refine(Boolean, messages.termsRequired),
  });
}

type PhoneLoginSchema = ReturnType<typeof createPhoneLoginSchema>;
export type PhoneLoginInput = z.input<PhoneLoginSchema>;
export type PhoneLoginValues = z.output<PhoneLoginSchema>;
