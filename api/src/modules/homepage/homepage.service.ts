import { logger } from "../../config/logger.js";
import { AppError, NotFoundError, ValidationError } from "../../core/errors/AppError.js";
import type { FileStorage } from "../../core/storage/fileStorage.js";
import { randomBase62 } from "../../core/utils/codeGenerator.js";
import { validateImage, type ImageRules } from "../../core/utils/imageValidation.js";
import { HomepageModel, MAX_HERO_IMAGES, type HomepageRecord } from "./homepage.model.js";

export const HERO_IMAGE_RULES: ImageRules & { maxBytes: number } = {
  label: "Banner image",
  minWidth: 600,
  minHeight: 150,
  aspect: [1, 4.5],
  maxBytes: 3 * 1024 * 1024,
};

export interface HomepageDto {
  heroImages: { id: string; url: string; width: number; height: number }[];
  showPeopleSharing: boolean;
}

const EMPTY: HomepageDto = { heroImages: [], showPeopleSharing: true };

const toDto = (h: HomepageRecord | null): HomepageDto =>
  h
    ? {
        heroImages: h.heroImages.map((i) => ({
          id: i._id.toString(),
          url: i.url,
          width: i.width,
          height: i.height,
        })),
        showPeopleSharing: h.showPeopleSharing,
      }
    : EMPTY;

const find = () => HomepageModel.findOne({ key: "homepage" }).lean<HomepageRecord>().exec();
const upsert = (update: Record<string, unknown>) =>
  HomepageModel.findOneAndUpdate({ key: "homepage" }, update, {
    upsert: true,
    new: true,
    setDefaultsOnInsert: true,
    runValidators: true,
  })
    .lean<HomepageRecord>()
    .exec();

/** Home page banners and options, edited on the admin "Homepage" page. */
export class HomepageService {
  constructor(private readonly storage: FileStorage) {}

  async get(): Promise<HomepageDto> {
    return toDto(await find());
  }

  async addImage(file: Express.Multer.File | undefined): Promise<HomepageDto> {
    if (!file) throw new ValidationError([{ path: "file", message: "Choose an image to upload" }]);
    if (file.size > HERO_IMAGE_RULES.maxBytes) {
      throw new AppError("Banner image must be under 3MB", 413, "FILE_TOO_LARGE");
    }
    if (((await find())?.heroImages.length ?? 0) >= MAX_HERO_IMAGES) {
      throw new AppError(
        `Up to ${MAX_HERO_IMAGES} banner images. Remove one first.`,
        409,
        "TOO_MANY_IMAGES",
      );
    }
    const image = validateImage(file.buffer, HERO_IMAGE_RULES);
    const key = `homepage/hero-${randomBase62(12)}.${image.type}`;
    const url = await this.storage.save(key, file.buffer, image.contentType);
    return toDto(
      await upsert({ $push: { heroImages: { url, width: image.width, height: image.height } } }),
    );
  }

  async removeImage(id: string): Promise<HomepageDto> {
    const current = await find();
    const image = current?.heroImages.find((i) => i._id.toString() === id);
    if (!image) throw new NotFoundError("Banner image");
    const updated = await upsert({ $pull: { heroImages: { _id: image._id } } });
    try {
      await this.storage.delete(image.url);
    } catch (error) {
      logger.warn({ err: error, url: image.url }, "Could not delete an unused image");
    }
    return toDto(updated);
  }

  /** New banner order (all current ids) and/or the "people sharing today" switch. */
  async update(input: { imageIds?: string[]; showPeopleSharing?: boolean }): Promise<HomepageDto> {
    const set: Record<string, unknown> = {};
    if (input.showPeopleSharing !== undefined) set.showPeopleSharing = input.showPeopleSharing;
    if (input.imageIds) {
      const images = (await find())?.heroImages ?? [];
      const byId = new Map(images.map((i) => [i._id.toString(), i]));
      const sameSet =
        input.imageIds.length === images.length && input.imageIds.every((id) => byId.has(id));
      if (!sameSet) {
        throw new ValidationError([
          { path: "imageIds", message: "The banner list changed. Reload and try again." },
        ]);
      }
      set.heroImages = input.imageIds.map((id) => byId.get(id));
    }
    return toDto(await upsert({ $set: set }));
  }
}
