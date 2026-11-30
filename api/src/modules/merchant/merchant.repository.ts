import type { Types } from "mongoose";
import { CampaignModel } from "../campaign/campaign.model.js";
import { CategoryModel, categoryNameKey, type CategoryRecord } from "./category.model.js";
import { MerchantModel, merchantNameKey, type MerchantRecord } from "./merchant.model.js";

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const isDuplicateKey = (error: unknown) =>
  typeof error === "object" && error !== null && (error as { code?: unknown }).code === 11000;

export class MerchantRepository {
  list(search: string | undefined, limit: number): Promise<MerchantRecord[]> {
    const query = search ? { name: new RegExp(escapeRegex(search), "i") } : {};
    return MerchantModel.find(query)
      .sort({ nameKey: 1 })
      .limit(limit)
      .lean<MerchantRecord[]>()
      .exec();
  }

  async categories(): Promise<string[]> {
    const saved = await CategoryModel.find().sort({ nameKey: 1 }).lean<CategoryRecord[]>().exec();
    return saved.map((c) => c.name);
  }

  /** The saved category with this name (any case), or a new one. */
  async findOrCreateCategory(name: string): Promise<CategoryRecord> {
    const nameKey = categoryNameKey(name);
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await CategoryModel.findOneAndUpdate(
          { nameKey },
          { $setOnInsert: { name: name.trim().replace(/\s+/g, " "), nameKey } },
          { upsert: true, new: true, runValidators: true },
        )
          .lean<CategoryRecord>()
          .orFail()
          .exec();
      } catch (error) {
        if (!isDuplicateKey(error) || attempt > 0) throw error;
      }
    }
    throw new Error("unreachable");
  }

  findById(id: Types.ObjectId | string): Promise<MerchantRecord | null> {
    return MerchantModel.findById(id).lean<MerchantRecord>().exec();
  }

  /** Existing merchant with this name, or a new one (safe when two saves race). */
  async findOrCreate(name: string, category: string): Promise<MerchantRecord> {
    const nameKey = merchantNameKey(name);
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await MerchantModel.findOneAndUpdate(
          { nameKey },
          { $setOnInsert: { name: name.trim().replace(/\s+/g, " "), nameKey, category } },
          { upsert: true, new: true, runValidators: true },
        )
          .lean<MerchantRecord>()
          .orFail()
          .exec();
      } catch (error) {
        if (!isDuplicateKey(error) || attempt > 0) throw error;
      }
    }
    throw new Error("unreachable");
  }

  update(
    id: Types.ObjectId,
    set: Partial<Pick<MerchantRecord, "category" | "logoUrl">>,
  ): Promise<MerchantRecord | null> {
    return MerchantModel.findByIdAndUpdate(id, { $set: set }, { new: true, runValidators: true })
      .lean<MerchantRecord>()
      .exec();
  }

  /** Copies merchant fields onto every campaign that uses the merchant. */
  async updateCampaigns(id: Types.ObjectId, set: Record<string, unknown>): Promise<void> {
    await CampaignModel.updateMany({ merchantId: id }, { $set: set }).exec();
  }
}
