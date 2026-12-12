import type { Metadata, Viewport } from "next";
import { Inter, Noto_Sans_Bengali } from "next/font/google";
import { cn } from "@/lib/cn";
import { getSiteOgImage } from "@/features/offers/api/homeData";
import { BRAND } from "@/lib/constants";
import { env } from "@/lib/env";
import { LOCALES } from "@/lib/i18n/config";
import { I18nProvider } from "@/lib/i18n/I18nProvider";
import { getI18n, getLocale } from "@/lib/i18n/server";
import { SmoothScroll } from "@/components/motion/SmoothScroll";
import { StoreProvider } from "@/store/StoreProvider";
import "../globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

// Inter has no Bangla letters; this font draws them (fetched only when Bangla text is shown).
const bengali = Noto_Sans_Bengali({
  variable: "--font-bengali",
  subsets: ["bengali"],
  display: "swap",
  preload: false,
});

/** One prerendered version of every page per language (see proxy.ts). */
export function generateStaticParams() {
  return LOCALES.map((lang) => ({ lang }));
}

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  const title = `${BRAND.name} — ${t.meta.title}`;
  const ogImage = await getSiteOgImage();
  return {
    metadataBase: new URL(env.NEXT_PUBLIC_SITE_URL),
    title: {
      default: title,
      template: `%s | ${BRAND.name}`,
    },
    description: t.meta.description,
    openGraph: {
      title,
      description: t.meta.description,
      siteName: BRAND.name,
      images: [ogImage],
      type: "website",
    },
    twitter: { card: "summary_large_image", title, images: [ogImage.url] },
  };
}

export const viewport: Viewport = {
  themeColor: "#e2136e",
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: LayoutProps<"/[lang]">) {
  const locale = await getLocale();
  return (
    // suppressHydrationWarning: browser extensions (Grammarly, translators…) add
    // attributes to <html>/<body> before React loads, and SmoothScroll adds classes
    // to <html>. This only ignores attribute differences on these two tags; real
    // mismatches inside the page are still reported.
    // translate="no": the site has its own Bangla/English switch. A browser's page
    // translation rewrites the text React is managing, which freezes live text
    // (countdowns, button states) and can crash updates.
    <html
      lang={locale}
      translate="no"
      className={cn(inter.variable, bengali.variable)}
      suppressHydrationWarning
    >
      {/* Phones/small tablets: a centered phone-width column. Desktop (md+): full width; each section is limited to --page-width. */}
      <body className="min-h-dvh bg-white font-sans" suppressHydrationWarning>
        <div className="bg-surface relative mx-auto flex min-h-dvh w-full max-w-[448px] flex-col shadow-[0_0_40px_-12px_rgb(0_0_0/0.15)] md:max-w-none md:shadow-none">
          <I18nProvider locale={locale}>
            <StoreProvider>
              <SmoothScroll>{children}</SmoothScroll>
            </StoreProvider>
          </I18nProvider>
        </div>
      </body>
    </html>
  );
}
