import "server-only";
import { unstable_rethrow } from "next/navigation";
import { cache } from "react";
import type { Terms } from "@/features/terms/types";
import { apiGet, apiGetOptional } from "@/lib/api/server";
import { OG_IMAGE } from "@/lib/constants";
import { withLocale } from "@/lib/i18n/config";
import { getLocale } from "@/lib/i18n/server";
import type { HomepageSettings, Offer, PublicStats } from "../types";

export interface HomePageData {
  offers: Offer[];
  stats: PublicStats;
  /** Null until an admin publishes Terms & Conditions. */
  terms: Terms | null;
  homepage: HomepageSettings;
}

const DEFAULT_HOMEPAGE: HomepageSettings = { heroImages: [], showPeopleSharing: true };

/**
 * Homepage settings in the page's language (a banner's Bangla version replaces it in Bangla).
 * Wrapped in React `cache` so the page and its link-preview metadata share one request.
 */
const getHomepageSettings = cache(async (): Promise<HomepageSettings> => {
  const settings = await apiGetOptional<HomepageSettings>(
    withLocale("/content/homepage", await getLocale()),
  );
  return settings ?? DEFAULT_HOMEPAGE;
});

/**
 * Link-preview image (Facebook, WhatsApp, X…): the first homepage banner set in the admin
 * panel, or the built-in image when there is none or the API can't be reached.
 */
export async function getSiteOgImage(): Promise<{ url: string; width: number; height: number }> {
  try {
    const [first] = (await getHomepageSettings()).heroImages;
    if (first) return { url: first.url, width: first.width, height: first.height };
  } catch (error) {
    unstable_rethrow(error); // Next.js's own control-flow errors must pass through.
  }
  return OG_IMAGE;
}

/**
 * Public home page data, fetched in parallel on the server at request time
 * (the API sets short Cache-Control headers and caches stats itself). Offers,
 * terms and banners are asked for in the page's language, so components show
 * them as they come.
 */
export async function getHomePageData(): Promise<HomePageData> {
  const locale = await getLocale();
  const [offers, stats, terms, homepage] = await Promise.all([
    apiGet<Offer[]>(withLocale("/campaigns", locale)),
    apiGet<PublicStats>("/stats/public"),
    apiGetOptional<Terms>(withLocale("/content/terms", locale)),
    getHomepageSettings(),
  ]);
  return { offers, stats, terms, homepage };
}
