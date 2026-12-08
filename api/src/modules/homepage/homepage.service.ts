import { logger } from "../../config/logger.js";
import { AppError, NotFoundError, ValidationError } from "../../core/errors/AppError.js";
import type { FileStorage } from "../../core/storage/fileStorage.js";
import type { Locale } from "../../core/i18n/locale.js";
import { randomBase62 } from "../../core/utils/codeGenerator.js";
import { validateImage, type ImageRules } from "../../core/utils/imageValidation.js";
import {
  HomepageModel,
  MAX_HERO_IMAGES,
  type HeroImageFile,
  type HomepageRecord,
} from "./homepage.model.js";

export const HERO_IMAGE_RULES: ImageRules & { maxBytes: number } = {
  label: "Banner image",
  minWidth: 600,
  minHeight: 150,
  aspect: [1, 4.5],
  maxBytes: 3 * 1024 * 1024,
};

/** What the offer site gets: each banner already in the visitor's language. */
export interface HomepageDto {
  heroImages: { id: string; url: string; width: number; height: number }[];
  showPeopleSharing: boolean;
}

/** What the admin page gets: each banner with its optional Bangla version. */
export interface HomepageAdminDto {
  heroImages: (HomepageDto["heroImages"][number] & { bn: HeroImageFile | null })[];
  showPeopleSharing: boolean;
}

const fileOf = ({ url, width, height }: HeroImageFile): HeroImageFile => ({ url, width, height });

const toAdminDto = (h: HomepageRecord | null): HomepageAdminDto => ({
  heroImages: (h?.heroImages ?? []).map((i) => ({
    id: i._id.toString(),
    ...fileOf(i),
    bn: i.bn ? fileOf(i.bn) : null,
  })),
  showPeopleSharing: h?.showPeopleSharing ?? true,
});

/** A banner's Bangla version takes its place in Bangla mode; one without keeps the default. */
const toDto = (h: HomepageRecord | null, locale: Locale): HomepageDto => ({
  heroImages: (h?.heroImages ?? []).map((i) => ({
    id: i._id.toString(),
    ...fileOf(locale === "bn" && i.bn ? i.bn : i),
  })),
  showPeopleSharing: h?.showPeopleSharing ?? true,
});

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

const setBangla = (id: string, bn: HeroImageFile | null) =>
  HomepageModel.findOneAndUpdate(
    { key: "homepage", "heroImages._id": id },
    { $set: { "heroImages.$.bn": bn } },
    { new: true, runValidators: true },
  )
    .lean<HomepageRecord>()
    .exec();

/** Home page banners and options, edited on the admin "Homepage" page. */
export class HomepageService {
  constructor(private readonly storage: FileStorage) {}

  async get(locale: Locale = "en"): Promise<HomepageDto> {
    return toDto(await find(), locale);
  }

  async getForAdmin(): Promise<HomepageAdminDto> {
    return toAdminDto(await find());
  }

  /** Checks an uploaded banner and stores the file. */
  private async store(file: Express.Multer.File | undefined, name: string): Promise<HeroImageFile> {
    if (!file) throw new ValidationError([{ path: "file", message: "Choose an image to upload" }]);
    if (file.size > HERO_IMAGE_RULES.maxBytes) {
      throw new AppError("Banner image must be under 3MB", 413, "FILE_TOO_LARGE");
    }
    const image = validateImage(file.buffer, HERO_IMAGE_RULES);
    const key = `homepage/${name}-${randomBase62(12)}.${image.type}`;
    const url = await this.storage.save(key, file.buffer, image.contentType);
    return { url, width: image.width, height: image.height };
  }

  /** The row is already saved: a leftover file must not turn that into an error. */
  private async removeFile(url: string): Promise<void> {
    try {
      await this.storage.delete(url);
    } catch (error) {
      logger.warn({ err: error, url }, "Could not delete an unused image");
    }
  }

  async addImage(file: Express.Multer.File | undefined): Promise<HomepageAdminDto> {
    if (((await find())?.heroImages.length ?? 0) >= MAX_HERO_IMAGES) {
      throw new AppError(
        `Up to ${MAX_HERO_IMAGES} banner images. Remove one first.`,
        409,
        "TOO_MANY_IMAGES",
      );
    }
    const image = await this.store(file, "hero");
    return toAdminDto(await upsert({ $push: { heroImages: image } }));
  }

  async removeImage(id: string): Promise<HomepageAdminDto> {
    const image = await this.requireImage(id);
    const updated = await upsert({ $pull: { heroImages: { _id: image._id } } });
    await this.removeFile(image.url);
    if (image.bn) await this.removeFile(image.bn.url);
    return toAdminDto(updated);
  }

  /** Sets or replaces the Bangla version of one banner (same image rules). */
  async setBanglaImage(
    id: string,
    file: Express.Multer.File | undefined,
  ): Promise<HomepageAdminDto> {
    const image = await this.requireImage(id);
    const bn = await this.store(file, "hero-bn");
    const updated = await setBangla(id, bn);
    if (!updated) {
      // The banner was removed while the file was uploading.
      await this.removeFile(bn.url);
      throw new NotFoundError("Banner image");
    }
    if (image.bn) await this.removeFile(image.bn.url);
    return toAdminDto(updated);
  }

  /** Back to showing the default banner in Bangla mode. */
  async removeBanglaImage(id: string): Promise<HomepageAdminDto> {
    const image = await this.requireImage(id);
    if (!image.bn) return this.getForAdmin();
    const updated = await setBangla(id, null);
    await this.removeFile(image.bn.url);
    return toAdminDto(updated);
  }

  private async requireImage(id: string) {
    const image = (await find())?.heroImages.find((i) => i._id.toString() === id);
    if (!image) throw new NotFoundError("Banner image");
    return image;
  }

  /** New banner order (all current ids) and/or the "people sharing today" switch. */
  async update(input: {
    imageIds?: string[];
    showPeopleSharing?: boolean;
  }): Promise<HomepageAdminDto> {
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
    return toAdminDto(await upsert({ $set: set }));
  }
}
