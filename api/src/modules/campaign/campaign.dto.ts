import type { CampaignLifecycle } from "./campaign.domain.js";
import type { CampaignRecord } from "./campaign.model.js";

/**
 * Public shape of a campaign for the offer site. Deliberately excludes admin
 * fields (anti-abuse settings, createdBy, publish status, sort order…).
 */
export interface PublicOfferDto {
  id: string;
  slug: string;
  merchantName: string;
  /** Card heading, e.g. "Foodi Food Fair" (campaign name). */
  title: string;
  /** Card sub-line, e.g. "Tk 200 discount on food orders" (offer title). */
  subtitle: string;
  description: string;
  bannerUrl: string | null;
  logoUrl: string | null;
  validityLabel: string;
  startAt: string;
  endAt: string;
  status: Extract<CampaignLifecycle, "live" | "ended">;
  reward: {
    title: string;
    /** Line above the prize, e.g. "You could win an". */
    headline: string;
    rank: number;
    bannerImageUrl: string | null;
    tileImageUrl: string | null;
  };
  /** Unique link opens across all participants (social proof). */
  totalOpens: number;
  /** This campaign's own terms (sanitised HTML); null → show the site-wide terms. */
  termsHtml: string | null;
  /** "Know more on offer finder" link on the shared-link page; null → hidden. */
  offerFinderUrl: string | null;
}

export const DEFAULT_PRIZE_HEADLINE = "You could win an";

export function toPublicOfferDto(
  campaign: CampaignRecord,
  status: PublicOfferDto["status"],
): PublicOfferDto {
  return {
    id: campaign._id.toString(),
    slug: campaign.slug,
    merchantName: campaign.merchantName,
    title: campaign.name,
    subtitle: campaign.offerTitle,
    description: campaign.description,
    bannerUrl: campaign.media.bannerUrl ?? null,
    logoUrl: campaign.media.logoUrl ?? null,
    validityLabel: campaign.schedule.validityLabel,
    startAt: campaign.schedule.startAt.toISOString(),
    endAt: campaign.schedule.endAt.toISOString(),
    status,
    reward: {
      title: campaign.reward.title,
      headline: campaign.reward.headline || DEFAULT_PRIZE_HEADLINE,
      rank: 1,
      bannerImageUrl: campaign.reward.bannerImageUrl ?? null,
      tileImageUrl: campaign.reward.tileImageUrl ?? campaign.reward.imageUrl ?? null,
    },
    totalOpens: campaign.stats.opens,
    termsHtml: campaign.termsHtml || null,
    offerFinderUrl: campaign.offerFinderUrl || null,
  };
}
