import "server-only";
import type { Terms } from "@/features/terms/types";
import { apiGet, apiGetOptional } from "@/lib/api/server";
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
    apiGetOptional<HomepageSettings>(withLocale("/content/homepage", locale)),
  ]);
  return { offers, stats, terms, homepage: homepage ?? DEFAULT_HOMEPAGE };
}
