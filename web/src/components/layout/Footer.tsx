import { BRAND } from "@/lib/constants";
import { formatNumber } from "@/lib/formatters";
import { getI18n } from "@/lib/i18n/server";

/** Figma "Footer" (node 480:598). */
export async function Footer() {
  const { locale, t } = await getI18n();
  return (
    <footer className="flex min-h-[82px] flex-col items-center gap-2.5 bg-[#e2136e] px-4 py-[22px] text-center text-[10px] leading-[1.4] text-white md:text-xs">
      <p>{t.footer.tagline}</p>
      <p className="whitespace-nowrap">
        {t.footer.rights(formatNumber(BRAND.copyrightYear, locale), BRAND.copyrightOwner)}
      </p>
    </footer>
  );
}
