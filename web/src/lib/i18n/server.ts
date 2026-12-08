import { notFound } from "next/navigation";
import { lang } from "next/root-params";
import { hasLocale, type Locale } from "./config";
import { getDictionary, type Dictionary } from "./dictionaries";

/**
 * Language of the page being rendered, for Server Components. It is the `[lang]`
 * route segment, which proxy.ts fills in from the visitor's cookie, so pages stay
 * prerendered per language instead of reading the cookie while rendering.
 */
export async function getLocale(): Promise<Locale> {
  const value = await lang();
  if (!hasLocale(value)) notFound();
  return value;
}

/** Locale and interface text for Server Components (client components: `useI18n`). */
export async function getI18n(): Promise<{ locale: Locale; t: Dictionary }> {
  const locale = await getLocale();
  return { locale, t: getDictionary(locale) };
}
