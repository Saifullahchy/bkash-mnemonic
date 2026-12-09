import { localized, type Locale } from "../../core/i18n/locale.js";
import { runsUntilLabel, validUntilLabel } from "../../core/utils/time.js";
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
  /** "Click to see the offer details" link on the shared-link page; null → hidden. */
  offerFinderUrl: string | null;
}

export const DEFAULT_PRIZE_HEADLINE = "You could win an";
const DEFAULT_PRIZE_HEADLINE_BN = "আপনি জিততে পারেন";

/**
 * Validity label shown to visitors: the Bangla one the admin wrote (when Bangla is asked
 * for), else "Runs until …" in the asked language for an automatic label, else the
 * admin's own default-language label as written.
 */
function publicValidityLabel(campaign: CampaignRecord, locale: Locale): string {
  const { validityLabel, endAt } = campaign.schedule;
  if (locale === "bn" && campaign.bn?.validityLabel) return campaign.bn.validityLabel;
  return validityLabel === validUntilLabel(endAt) ? runsUntilLabel(endAt, locale) : validityLabel;
}

/**
 * Texts come in the asked language where a Bangla version was entered, and in
 * the default language otherwise, so callers never choose between the two.
 */
export function toPublicOfferDto(
  campaign: CampaignRecord,
  status: PublicOfferDto["status"],
  locale: Locale = "en",
): PublicOfferDto {
  const bn = campaign.bn;
  const headline = localized(locale, campaign.reward.headline, bn?.rewardHeadline);
  return {
    id: campaign._id.toString(),
    slug: campaign.slug,
    merchantName: campaign.merchantName,
    title: localized(locale, campaign.name, bn?.name),
    subtitle: localized(locale, campaign.offerTitle, bn?.offerTitle),
    description: localized(locale, campaign.description, bn?.description),
    bannerUrl: campaign.media.bannerUrl ?? null,
    logoUrl: campaign.media.logoUrl ?? null,
    validityLabel: publicValidityLabel(campaign, locale),
    startAt: campaign.schedule.startAt.toISOString(),
    endAt: campaign.schedule.endAt.toISOString(),
    status,
    reward: {
      title: localized(locale, campaign.reward.title, bn?.rewardTitle),
      headline: headline || (locale === "bn" ? DEFAULT_PRIZE_HEADLINE_BN : DEFAULT_PRIZE_HEADLINE),
      rank: 1,
      bannerImageUrl: campaign.reward.bannerImageUrl ?? null,
      tileImageUrl: campaign.reward.tileImageUrl ?? campaign.reward.imageUrl ?? null,
    },
    totalOpens: campaign.stats.opens,
    termsHtml: localized(locale, campaign.termsHtml, bn?.termsHtml) || null,
    offerFinderUrl: campaign.offerFinderUrl || null,
  };
}
