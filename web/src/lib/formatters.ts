import type { Locale } from "@/lib/i18n/config";

// South-Asian digit grouping, e.g. 152053 -> "1,52,053" (matches the design);
// Bangla uses the same grouping with Bangla digits: "১,৫২,০৫৩".
const NUMBER_LOCALE: Record<Locale, string> = { en: "en-IN", bn: "bn-BD" };

const countFormatters = {
  en: new Intl.NumberFormat(NUMBER_LOCALE.en),
  bn: new Intl.NumberFormat(NUMBER_LOCALE.bn),
} satisfies Record<Locale, Intl.NumberFormat>;

const plainFormatters = {
  en: new Intl.NumberFormat(NUMBER_LOCALE.en, { useGrouping: false }),
  bn: new Intl.NumberFormat(NUMBER_LOCALE.bn, { useGrouping: false }),
} satisfies Record<Locale, Intl.NumberFormat>;

export function formatCount(value: number, locale: Locale): string {
  return countFormatters[locale].format(value);
}

/** A number without separators in the language's digits (step numbers, ranks, years). */
export function formatNumber(value: number, locale: Locale): string {
  return plainFormatters[locale].format(value);
}

/** "friend" / "friends" style pluralisation for English copy. */
export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return count === 1 ? singular : plural;
}

/** Masks a BD phone for display: 01712345678 -> 017•••••678 */
export function maskPhone(phone: string): string {
  if (phone.length < 6) return phone;
  return `${phone.slice(0, 3)}${"•".repeat(phone.length - 6)}${phone.slice(-3)}`;
}
