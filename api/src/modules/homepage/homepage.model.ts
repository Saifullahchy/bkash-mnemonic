import { Schema, model, type Types } from "mongoose";

export interface HeroImageFile {
  url: string;
  width: number;
  height: number;
}

export interface HeroImage extends HeroImageFile {
  _id: Types.ObjectId;
  /** The same banner with Bangla text, shown in its place in Bangla mode; unset → this one. */
  bn?: HeroImageFile | null;
}

/**
 * Home page settings (one document): the banner images that replace the built-in
 * "Share Offers, Win Prizes" card, in display order, and whether the
 * "people sharing today" count is shown.
 */
export interface Homepage {
  key: "homepage";
  heroImages: HeroImage[];
  showPeopleSharing: boolean;
}

export type HomepageRecord = Homepage & { _id: Types.ObjectId };

export const MAX_HERO_IMAGES = 10;

const homepageSchema = new Schema<Homepage>(
  {
    key: { type: String, enum: ["homepage"], required: true, default: "homepage" },
    heroImages: {
      type: [
        {
          url: { type: String, required: true },
          width: { type: Number, required: true, min: 1 },
          height: { type: Number, required: true, min: 1 },
          bn: {
            type: new Schema<HeroImageFile>(
              {
                url: { type: String, required: true },
                width: { type: Number, required: true, min: 1 },
                height: { type: Number, required: true, min: 1 },
              },
              { _id: false },
            ),
            default: null,
          },
        },
      ],
      default: [],
    },
    showPeopleSharing: { type: Boolean, default: true },
  },
  { timestamps: true },
);

homepageSchema.index({ key: 1 }, { unique: true });

export const HomepageModel = model<Homepage>("Homepage", homepageSchema);
