/** Languages the site's own interface text is available in. */
export const LOCALES = ["en", "bn"] as const;

export type Locale = (typeof LOCALES)[number];

/** Used until the visitor picks a language with the header toggle. */
export const DEFAULT_LOCALE: Locale = "en";

/** Remembers the visitor's choice; read by proxy.ts on every page request. */
export const LOCALE_COOKIE = "lang";
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export function hasLocale(value: string | undefined): value is Locale {
  return (LOCALES as readonly string[]).includes(value ?? "");
}
