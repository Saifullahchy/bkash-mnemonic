import { CampaignModel, type CampaignRecord } from "../../modules/campaign/campaign.model.js";
import { MerchantRepository } from "../../modules/merchant/merchant.repository.js";
import { merchantNameKey } from "../../modules/merchant/merchant.model.js";

/**
 * Saves a merchant for every campaign created before merchants existed, and links
 * the campaigns to it. Campaigns of the same merchant share the newest logo found.
 * Safe to run again: linked campaigns are skipped.
 */
export async function backfillMerchants(): Promise<{ merchants: number; campaigns: number }> {
  const repository = new MerchantRepository();
  const unlinked = await CampaignModel.find({ merchantId: null })
    .sort({ createdAt: -1 })
    .select({ merchantName: 1, media: 1 })
    .lean<Pick<CampaignRecord, "_id" | "merchantName" | "media">[]>()
    .exec();

  const groups = new Map<string, typeof unlinked>();
  for (const campaign of unlinked) {
    const key = merchantNameKey(campaign.merchantName);
    groups.set(key, [...(groups.get(key) ?? []), campaign]);
  }

  for (const campaigns of groups.values()) {
    const newest = campaigns[0]!;
    let merchant = await repository.findOrCreate(newest.merchantName, "");
    const logo = campaigns.find((c) => c.media.logoUrl)?.media.logoUrl ?? null;
    if (!merchant.logoUrl && logo) {
      merchant = (await repository.update(merchant._id, { logoUrl: logo })) ?? merchant;
    }
    await CampaignModel.updateMany(
      { _id: { $in: campaigns.map((c) => c._id) } },
      {
        $set: {
          merchantId: merchant._id,
          merchantName: merchant.name,
          merchantCategory: merchant.category,
          ...(merchant.logoUrl ? { "media.logoUrl": merchant.logoUrl } : {}),
        },
      },
    ).exec();
  }
  return { merchants: groups.size, campaigns: unlinked.length };
}
