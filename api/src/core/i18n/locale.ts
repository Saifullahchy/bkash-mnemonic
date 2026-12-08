import type { Request } from "express";

/** Languages the offer site can be shown in. Admin-entered content is English by default. */
export const LOCALES = ["en", "bn"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";

/**
 * Language a public request asks for: `?lang=bn`. It is a query parameter (not a
 * header) so each language has its own URL and browsers/CDNs cache them apart
 * without `Vary`. Anything else, or nothing, means the default language.
 */
export function localeOf(req: Request): Locale {
  const value: unknown = req.query.lang;
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value)
    ? (value as Locale)
    : DEFAULT_LOCALE;
}

/** The Bangla text when Bangla is asked for and exists; otherwise the default text. */
export function localized(locale: Locale, base: string, bangla: string | null | undefined): string {
  return locale === "bn" && bangla ? bangla : base;
}
