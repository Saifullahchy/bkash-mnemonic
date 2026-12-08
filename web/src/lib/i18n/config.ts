/** Languages the site's own interface text is available in. */
export const LOCALES = ["en", "bn"] as const;

export type Locale = (typeof LOCALES)[number];

/** Used until the visitor picks a language with the header toggle. */
export const DEFAULT_LOCALE: Locale = "bn";

/**
 * Language the API answers in when a request names none: the text entered in the
 * admin panel's main (English) fields. Not the same as the site's default above.
 */
const API_DEFAULT_LOCALE: Locale = "en";

/** Remembers the visitor's choice; read by proxy.ts on every page request. */
export const LOCALE_COOKIE = "lang";
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export function hasLocale(value: string | undefined): value is Locale {
  return (LOCALES as readonly string[]).includes(value ?? "");
}

/**
 * Adds the language to an API path, so campaigns, terms and banners entered in the
 * admin panel come back in the page's language (the API falls back to the default
 * text where no Bangla version exists). The API's own default keeps the plain path.
 */
export function withLocale(path: string, locale: Locale): string {
  if (locale === API_DEFAULT_LOCALE) return path;
  return `${path}${path.includes("?") ? "&" : "?"}lang=${locale}`;
}
