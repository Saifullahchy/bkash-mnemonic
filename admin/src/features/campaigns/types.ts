/** Mirrors AdminCampaignDto in offer-finder-api. */
export type Lifecycle = "draft" | "scheduled" | "live" | "ended";
export type CampaignFilter = "all" | Lifecycle;
export type RankingBasis = "opens" | "shares";
export type MediaKind = "banner" | "logo" | "reward-banner" | "prize-tile";

export interface AntiAbuseSettings {
  maxLinksPerDevice: number;
  maxOpensPerSubnetPerHour: number;
  maxOpensPerLinkPer10Min: number;
}

/** Optional Bangla versions of the texts shown on the offer site; "" = not translated. */
export interface CampaignBangla {
  name: string;
  offerTitle: string;
  description: string;
  rewardTitle: string;
  rewardHeadline: string;
  validityLabel: string;
  termsHtml: string;
}

export interface AdminCampaign {
  id: string;
  slug: string;
  name: string;
  merchantName: string;
  /** Saved merchant; its name, category and logo are copied onto the campaign. */
  merchantId: string | null;
  merchantCategory: string;
  offerTitle: string;
  description: string;
  reward: {
    title: string;
    /** Line above the prize on the shared-link page; empty → "You could win an". */
    headline: string;
    /** Artwork for the app's whole reward banner; null → the app's built-in banner. */
    bannerImageUrl: string | null;
    /** Prize picture: shared-link tile and the built-in reward banner. */
    tileImageUrl: string | null;
    /** Older campaigns' prize picture: used when there is no `tileImageUrl`. */
    imageUrl: string | null;
    winnerSelection: "top_sharer";
    numberOfWinners: number;
    rankingBasis: RankingBasis;
  };
  schedule: { startAt: string; endAt: string; validityLabel: string };
  /** This campaign's terms (rich text); empty → the site-wide terms. */
  termsHtml: string;
  /** "Click to see the offer details" link on the shared-link page; empty → hidden. */
  offerFinderUrl: string;
  bn: CampaignBangla;
  media: { bannerUrl: string | null; logoUrl: string | null };
  settings: {
    requirePhone: boolean;
    requireOtp: boolean;
    showOnHome: boolean;
    countLinkOpens: boolean;
    antiAbuse: AntiAbuseSettings;
  };
  status: "draft" | "published";
  lifecycle: Lifecycle;
  isActive: boolean;
  sortOrder: number;
  stats: { participants: number; shares: number; opens: number };
  winnerAnnouncedAt: string | null;
  publishReadiness: {
    basicInfo: boolean;
    reward: boolean;
    schedule: boolean;
    banner: boolean;
    logo: boolean;
    rewardImage: boolean;
    prizeTile: boolean;
    canPublish: boolean;
    missing: string[];
  };
  createdAt: string;
  updatedAt: string;
}

export interface CampaignListParams {
  status: CampaignFilter;
  search?: string;
  active?: "true" | "false";
  page: number;
  limit: number;
}

export interface CampaignList {
  items: AdminCampaign[];
  total: number;
  page: number;
  limit: number;
  counts: Record<CampaignFilter, number>;
}

/** Body for create (full) and update (partial) — see the API's zod schemas. */
export interface CampaignInput {
  name: string;
  /** Picks the saved merchant with this name, or saves a new one. */
  merchantName: string;
  /** Becomes the merchant's category, for all of its campaigns. */
  merchantCategory: string;
  offerTitle: string;
  description: string;
  reward: {
    title: string;
    headline: string;
    numberOfWinners: number;
    rankingBasis: RankingBasis;
  };
  termsHtml: string;
  offerFinderUrl: string;
  bn: CampaignBangla;
  schedule: { startAt: string; endAt: string; validityLabel: string };
  settings: {
    requirePhone: boolean;
    showOnHome: boolean;
    countLinkOpens: boolean;
    antiAbuse: AntiAbuseSettings;
  };
}

/** A saved merchant (GET /admin/merchants), reused across campaigns. */
export interface Merchant {
  id: string;
  name: string;
  category: string;
  logoUrl: string | null;
}

/** Same rule as the API: "Bata", " bata" and "BATA" are one merchant. */
export const merchantNameKey = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();
