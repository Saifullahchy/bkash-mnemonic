import { Schema, model, type Types } from "mongoose";
import { merchantNameKey } from "./merchant.model.js";

/** A merchant category saved for reuse ("Grocery", "Food"…); "food" and "Food" are one. */
export interface Category {
  name: string;
  nameKey: string;
}

export type CategoryRecord = Category & { _id: Types.ObjectId };

export const categoryNameKey = merchantNameKey;

const categorySchema = new Schema<Category>(
  {
    name: { type: String, required: true, trim: true, maxlength: 40 },
    nameKey: { type: String, required: true },
  },
  { timestamps: true },
);

categorySchema.index({ nameKey: 1 }, { unique: true });

export const CategoryModel = model<Category>("Category", categorySchema);
