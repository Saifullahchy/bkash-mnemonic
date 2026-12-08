import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { localeOf } from "../../core/i18n/locale.js";
import { objectIdSchema } from "../../core/http/schemas.js";
import { sendSuccess } from "../../core/http/apiResponse.js";
import { setNoStore, setPublicCache } from "../../core/http/cache.js";
import type { AdminAuthMiddleware } from "../../middlewares/adminAuth.js";
import { singleImageUpload } from "../../middlewares/upload.js";
import { validate, validated } from "../../middlewares/validate.js";
import { MAX_HERO_IMAGES } from "./homepage.model.js";
import { HERO_IMAGE_RULES, type HomepageService } from "./homepage.service.js";

export const updateHomepageSchema = {
  body: z
    .object({
      imageIds: z.array(objectIdSchema).max(MAX_HERO_IMAGES),
      showPeopleSharing: z.boolean(),
    })
    .partial()
    .strict()
    .refine((b) => Object.keys(b).length > 0, "Nothing to update"),
};
export const heroImageIdSchema = { params: z.object({ id: objectIdSchema }) };

export class HomepageController {
  constructor(private readonly service: HomepageService) {}

  /** Public: GET /v1/content/homepage */
  getPublic = async (req: Request, res: Response): Promise<void> => {
    setPublicCache(res, 60);
    sendSuccess(res, await this.service.get(localeOf(req)));
  };

  getAdmin = async (_req: Request, res: Response): Promise<void> => {
    setNoStore(res);
    sendSuccess(res, await this.service.getForAdmin());
  };

  addImage = async (req: Request, res: Response): Promise<void> => {
    sendSuccess(res, await this.service.addImage(req.file), { status: 201 });
  };

  removeImage = async (req: Request, res: Response): Promise<void> => {
    const { params } = validated(req, heroImageIdSchema);
    sendSuccess(res, await this.service.removeImage(params.id));
  };

  setBanglaImage = async (req: Request, res: Response): Promise<void> => {
    const { params } = validated(req, heroImageIdSchema);
    sendSuccess(res, await this.service.setBanglaImage(params.id, req.file));
  };

  removeBanglaImage = async (req: Request, res: Response): Promise<void> => {
    const { params } = validated(req, heroImageIdSchema);
    sendSuccess(res, await this.service.removeBanglaImage(params.id));
  };

  update = async (req: Request, res: Response): Promise<void> => {
    const { body } = validated(req, updateHomepageSchema);
    sendSuccess(res, await this.service.update(body));
  };
}

/** Mounted at /v1/admin/homepage behind requireAdmin; only "admin" can change it. */
export function createAdminHomepageRouter(
  controller: HomepageController,
  auth: AdminAuthMiddleware,
): Router {
  const router = Router();
  const canWrite = auth.requireRole("admin");
  router.get("/", controller.getAdmin);
  router.patch("/", canWrite, validate(updateHomepageSchema), controller.update);
  router.post(
    "/images",
    canWrite,
    singleImageUpload(HERO_IMAGE_RULES.maxBytes),
    controller.addImage,
  );
  router.delete("/images/:id", canWrite, validate(heroImageIdSchema), controller.removeImage);
  // A banner's optional Bangla version, shown in its place when the site is in Bangla.
  router.put(
    "/images/:id/bn",
    canWrite,
    validate(heroImageIdSchema),
    singleImageUpload(HERO_IMAGE_RULES.maxBytes),
    controller.setBanglaImage,
  );
  router.delete(
    "/images/:id/bn",
    canWrite,
    validate(heroImageIdSchema),
    controller.removeBanglaImage,
  );
  return router;
}
