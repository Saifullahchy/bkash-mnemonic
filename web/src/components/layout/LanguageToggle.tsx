"use client";

import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { cn } from "@/lib/cn";
import { LOCALE_COOKIE, LOCALE_COOKIE_MAX_AGE, type Locale } from "@/lib/i18n/config";
import { useI18n } from "@/lib/i18n/I18nProvider";

const OPTIONS: { locale: Locale; label: string; name: string }[] = [
  { locale: "bn", label: "BN", name: "বাংলা" },
  { locale: "en", label: "ENG", name: "English" },
];

/** Remembers the choice for a year; proxy.ts reads it on the next request. */
function saveLocale(locale: Locale) {
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=${LOCALE_COOKIE_MAX_AGE}; samesite=lax`;
}

/**
 * BN / ENG switch in the header. Saves the choice in a cookie and re-renders the
 * page on the server in that language (see proxy.ts); nothing else on the page resets.
 */
export function LanguageToggle() {
  const router = useRouter();
  const { locale, t } = useI18n();
  const [, startTransition] = useTransition();
  // Highlight the tapped language straight away, while the page re-renders.
  const [active, setActive] = useOptimistic(locale);

  const choose = (next: Locale) => {
    if (next === locale) return;
    saveLocale(next);
    startTransition(() => {
      setActive(next);
      router.refresh();
    });
  };

  return (
    <div
      role="group"
      aria-label={t.language.label}
      className="flex h-9 items-center rounded-[50px] bg-[#fce7f1] p-[3px]"
    >
      {OPTIONS.map((option) => (
        <button
          key={option.locale}
          type="button"
          lang={option.locale}
          aria-label={option.name}
          aria-pressed={active === option.locale}
          onClick={() => choose(option.locale)}
          className={cn(
            "h-full min-w-[42px] rounded-[50px] px-2.5 text-xs leading-none font-bold transition-colors focus-visible:ring-2 focus-visible:ring-[#e2136e] focus-visible:ring-offset-1 focus-visible:outline-none",
            active === option.locale
              ? "bg-[#e2136e] text-white shadow-[0_2px_6px_-2px_rgb(226_19_110/0.6)]"
              : "text-[#e2136e] hover:bg-[#f9d3e4]",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
