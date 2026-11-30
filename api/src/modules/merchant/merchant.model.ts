import { Schema, model, type Types } from "mongoose";

/**
 * A merchant saved once and reused by campaigns (picked by name in the admin form).
 * Campaigns keep a copy of the name, category and logo so the public pages read
 * a single document; changing the merchant updates every campaign that uses it.
 */
export interface Merchant {
  name: string;
  /** Lower-cased, single-spaced name: "Bata", "bata " and "BATA" are one merchant. */
  nameKey: string;
  category: string;
  logoUrl: string | null;
}

export type MerchantRecord = Merchant & {
  _id: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
};

export const merchantNameKey = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

const merchantSchema = new Schema<Merchant>(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    nameKey: { type: String, required: true },
    category: { type: String, default: "", trim: true, maxlength: 40 },
    logoUrl: { type: String, default: null },
  },
  { timestamps: true },
);

merchantSchema.index({ nameKey: 1 }, { unique: true });

export const MerchantModel = model<Merchant>("Merchant", merchantSchema);
