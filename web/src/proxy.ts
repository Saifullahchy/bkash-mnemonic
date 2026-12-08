import { NextResponse, type NextRequest } from "next/server";
import {
  DEFAULT_LOCALE,
  hasLocale,
  LOCALE_COOKIE,
  LOCALE_COOKIE_MAX_AGE,
  type Locale,
} from "@/lib/i18n/config";

/**
 * Picks the page language before rendering. Pages live under app/[lang], but the
 * address bar never shows the language: "/" is served from "/en" or "/bn" according
 * to the visitor's cookie (set by the header toggle). Because the language is part
 * of the internal route, each language keeps its own prerendered shell and the
 * first HTML is already in the right language.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const [, first, ...rest] = pathname.split("/");

  // "/bn/..." typed or linked directly: remember that language, show the plain address.
  if (hasLocale(first)) {
    const url = request.nextUrl.clone();
    url.pathname = `/${rest.join("/")}`;
    const response = NextResponse.redirect(url);
    response.cookies.set(LOCALE_COOKIE, first, {
      path: "/",
      maxAge: LOCALE_COOKIE_MAX_AGE,
      sameSite: "lax",
    });
    return response;
  }

  const cookie = request.cookies.get(LOCALE_COOKIE)?.value;
  const locale: Locale = hasLocale(cookie) ? cookie : DEFAULT_LOCALE;
  const url = request.nextUrl.clone();
  url.pathname = `/${locale}${pathname === "/" ? "" : pathname}`;
  return NextResponse.rewrite(url);
}

export const config = {
  // Pages only: not the API proxy, health check, Next's own files, or anything with a
  // file extension (favicon, /images, /mock).
  matcher: ["/((?!api/|healthz|_next/|.*\\..*).*)"],
};
