import { Schema, model, type Types } from "mongoose";

export const RANKING_BASIS = ["opens", "shares"] as const;
export const WINNER_SELECTION = ["top_sharer"] as const;
export const PUBLISH_STATUS = ["draft", "published"] as const;

/**
 * Bangla versions of the texts shown on the offer site. All optional: an empty
 * one means the site shows the default (English) text in Bangla mode too.
 */
export interface CampaignBangla {
  name: string;
  offerTitle: string;
  description: string;
  rewardTitle: string;
  rewardHeadline: string;
  validityLabel: string;
  termsHtml: string;
}

export interface Campaign {
  slug: string;
  name: string;
  merchantName: string;
  /** Saved merchant this campaign uses; name, category and logo are copied from it. */
  merchantId: Types.ObjectId | null;
  merchantCategory: string;
  offerTitle: string;
  description: string;
  reward: {
    title: string;
    /** Line above the prize on the shared-link page; empty → "You could win an". */
    headline: string;
    /** Artwork that replaces the whole reward banner; unset → the built-in design. */
    bannerImageUrl: string | null;
    /** Prize picture for the shared-link tile and the built-in reward banner. */
    tileImageUrl: string | null;
    /** Older campaigns' prize picture: used when there is no `tileImageUrl`. */
    imageUrl: string | null;
    winnerSelection: (typeof WINNER_SELECTION)[number];
    numberOfWinners: number;
    rankingBasis: (typeof RANKING_BASIS)[number];
  };
  schedule: { startAt: Date; endAt: Date; validityLabel: string };
  /** This campaign's terms (sanitised rich text); empty → the site-wide terms. */
  termsHtml: string;
  /** This offer's page on offer finder ("Know more" on the shared link); empty → no link. */
  offerFinderUrl: string;
  /** Missing on campaigns saved before Bangla content existed. */
  bn?: CampaignBangla;
  media: { bannerUrl: string | null; logoUrl: string | null };
  settings: {
    requirePhone: boolean;
    requireOtp: boolean;
    showOnHome: boolean;
    countLinkOpens: boolean;
    antiAbuse: {
      maxLinksPerDevice: number;
      maxOpensPerSubnetPerHour: number;
      maxOpensPerLinkPer10Min: number;
    };
  };
  status: (typeof PUBLISH_STATUS)[number];
  isActive: boolean;
  sortOrder: number;
  stats: { participants: number; shares: number; opens: number };
  winnerAnnouncedAt: Date | null;
  /** Snapshot taken when winners are announced (immutable afterwards). */
  winners: CampaignWinner[];
  createdBy: Types.ObjectId | null;
}

export interface CampaignWinner {
  rank: number;
  participantId: Types.ObjectId;
  phone: string;
  opens: number;
  shares: number;
}

/**
 * Only draft/published is stored. Whether a published campaign is
 * scheduled, live or ended is derived from its dates (campaign.domain.ts),
 * so no cron job is needed to flip statuses and they can never be stale.
 */
const campaignSchema = new Schema<Campaign>(
  {
    slug: { type: String, required: true, trim: true, lowercase: true, maxlength: 80 },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    merchantName: { type: String, required: true, trim: true, maxlength: 60 },
    merchantId: { type: Schema.Types.ObjectId, ref: "Merchant", default: null },
    merchantCategory: { type: String, default: "", trim: true, maxlength: 40 },
    offerTitle: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, default: "", trim: true, maxlength: 600 },

    reward: {
      title: { type: String, required: true, trim: true, maxlength: 80 },
      headline: { type: String, default: "", trim: true, maxlength: 40 },
      imageUrl: { type: String, default: null },
      bannerImageUrl: { type: String, default: null },
      tileImageUrl: { type: String, default: null },
      winnerSelection: { type: String, enum: WINNER_SELECTION, default: "top_sharer" },
      numberOfWinners: { type: Number, default: 1, min: 1, max: 100 },
      rankingBasis: { type: String, enum: RANKING_BASIS, default: "opens" },
    },

    schedule: {
      startAt: { type: Date, required: true },
      endAt: { type: Date, required: true },
      validityLabel: { type: String, default: "", trim: true, maxlength: 40 },
    },

    termsHtml: { type: String, default: "", maxlength: 30_000 },
    offerFinderUrl: { type: String, default: "", trim: true, maxlength: 500 },

    /** Same limits as the default-language fields they translate. */
    bn: {
      name: { type: String, default: "", trim: true, maxlength: 80 },
      offerTitle: { type: String, default: "", trim: true, maxlength: 120 },
      description: { type: String, default: "", trim: true, maxlength: 600 },
      rewardTitle: { type: String, default: "", trim: true, maxlength: 80 },
      rewardHeadline: { type: String, default: "", trim: true, maxlength: 40 },
      validityLabel: { type: String, default: "", trim: true, maxlength: 40 },
      termsHtml: { type: String, default: "", maxlength: 30_000 },
    },

    media: {
      bannerUrl: { type: String, default: null },
      logoUrl: { type: String, default: null },
    },

    settings: {
      requirePhone: { type: Boolean, default: true },
      requireOtp: { type: Boolean, default: false },
      showOnHome: { type: Boolean, default: true },
      countLinkOpens: { type: Boolean, default: true },
      /** Anti count-boosting caps (phase 4), editable per campaign. */
      antiAbuse: {
        maxLinksPerDevice: { type: Number, default: 3, min: 1 },
        maxOpensPerSubnetPerHour: { type: Number, default: 5, min: 1 },
        maxOpensPerLinkPer10Min: { type: Number, default: 50, min: 1 },
      },
    },

    status: { type: String, enum: PUBLISH_STATUS, default: "draft", required: true },
    /** Admin on/off switch; an inactive campaign is hidden and stops counting. */
    isActive: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },

    /** Denormalised counters, incremented atomically; rebuildable from source collections. */
    stats: {
      participants: { type: Number, default: 0, min: 0 },
      shares: { type: Number, default: 0, min: 0 },
      opens: { type: Number, default: 0, min: 0 },
    },

    winnerAnnouncedAt: { type: Date, default: null },
    winners: {
      type: [
        {
          _id: false,
          rank: { type: Number, required: true },
          participantId: { type: Schema.Types.ObjectId, ref: "Participant", required: true },
          phone: { type: String, required: true },
          opens: { type: Number, required: true },
          shares: { type: Number, required: true },
        },
      ],
      default: [],
    },
    createdBy: { type: Schema.Types.ObjectId, ref: "Admin", default: null },
  },
  { timestamps: true },
);

campaignSchema.index({ slug: 1 }, { unique: true });
// Public home listing: published + active + visible, filtered by date window.
campaignSchema.index({ status: 1, isActive: 1, "settings.showOnHome": 1, "schedule.endAt": 1 });
// Updating a merchant updates all of its campaigns.
campaignSchema.index({ merchantId: 1 });

// Document-level invariant (path validators get a Query as `this` during updates,
// so cross-field rules for updates are enforced in the admin service instead).
campaignSchema.pre("validate", function () {
  if (this.schedule.endAt <= this.schedule.startAt) {
    this.invalidate("schedule.endAt", "endAt must be after startAt");
  }
});

export type CampaignRecord = Campaign & { _id: Types.ObjectId; createdAt: Date; updatedAt: Date };

export const CampaignModel = model<Campaign>("Campaign", campaignSchema);
