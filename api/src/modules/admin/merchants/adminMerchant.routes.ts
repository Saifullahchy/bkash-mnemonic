import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { sendSuccess } from "../../../core/http/apiResponse.js";
import { setNoStore } from "../../../core/http/cache.js";
import { validate, validated } from "../../../middlewares/validate.js";
import type { MerchantService } from "../../merchant/merchant.service.js";

export const listMerchantsSchema = {
  query: z
    .object({
      search: z.string().trim().max(60).optional(),
      limit: z.coerce.number().int().min(1).max(500).default(200),
    })
    .strict(),
};

/**
 * Saved merchants for the campaign form's merchant picker and category suggestions.
 * Merchants are created and changed by saving a campaign (see AdminCampaignService).
 */
export class AdminMerchantController {
  constructor(private readonly service: MerchantService) {}

  list = async (req: Request, res: Response): Promise<void> => {
    const { query } = validated(req, listMerchantsSchema);
    setNoStore(res);
    sendSuccess(res, await this.service.list(query.search, query.limit));
  };

  categories = async (_req: Request, res: Response): Promise<void> => {
    setNoStore(res);
    sendSuccess(res, await this.service.categories());
  };
}

/** Mounted at /v1/admin/merchants behind requireAdmin (both roles can read). */
export function createAdminMerchantRouter(controller: AdminMerchantController): Router {
  const router = Router();
  router.get("/", validate(listMerchantsSchema), controller.list);
  router.get("/categories", controller.categories);
  return router;
}
