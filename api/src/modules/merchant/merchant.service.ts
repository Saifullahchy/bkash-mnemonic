import type { Types } from "mongoose";
import type { MerchantRecord } from "./merchant.model.js";
import type { MerchantRepository } from "./merchant.repository.js";

export interface MerchantDto {
  id: string;
  name: string;
  category: string;
  logoUrl: string | null;
}

export const toMerchantDto = (m: MerchantRecord): MerchantDto => ({
  id: m._id.toString(),
  name: m.name,
  category: m.category,
  logoUrl: m.logoUrl ?? null,
});

/**
 * Saved merchants for the admin campaign form. Campaigns copy the merchant's
 * name, category and logo; changing the category or logo here updates them all.
 */
export class MerchantService {
  constructor(private readonly merchants: MerchantRepository) {}

  async list(search: string | undefined, limit: number): Promise<MerchantDto[]> {
    return (await this.merchants.list(search, limit)).map(toMerchantDto);
  }

  categories(): Promise<string[]> {
    return this.merchants.categories();
  }

  findById(id: Types.ObjectId): Promise<MerchantRecord | null> {
    return this.merchants.findById(id);
  }

  /**
   * The merchant a campaign is saved with: found by name, or created.
   * A given category becomes the merchant's category (and every campaign's).
   */
  async resolve(name: string, category: string | undefined): Promise<MerchantRecord> {
    // Categories are saved for reuse; "food" becomes the saved "Food".
    const wanted = category?.trim()
      ? (await this.merchants.findOrCreateCategory(category)).name
      : category?.trim();
    const merchant = await this.merchants.findOrCreate(name, wanted ?? "");
    if (wanted === undefined || wanted === merchant.category) return merchant;
    const updated = (await this.merchants.update(merchant._id, { category: wanted })) ?? merchant;
    await this.merchants.updateCampaigns(merchant._id, { merchantCategory: updated.category });
    return updated;
  }

  /** Sets the merchant's logo on it and all its campaigns; returns the previous logo URL. */
  async setLogo(merchant: MerchantRecord, logoUrl: string): Promise<string | null> {
    await this.merchants.update(merchant._id, { logoUrl });
    await this.merchants.updateCampaigns(merchant._id, { "media.logoUrl": logoUrl });
    return merchant.logoUrl;
  }
}
