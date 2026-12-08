import type { Request, Response } from "express";
import { localeOf } from "../../core/i18n/locale.js";
import { setPublicCache } from "../../core/http/cache.js";
import { sendSuccess } from "../../core/http/apiResponse.js";
import { validated } from "../../middlewares/validate.js";
import { getCampaignSchema } from "./campaign.schema.js";
import type { CampaignService } from "./campaign.service.js";

/** HTTP adapter only: read validated input, call the service, send the envelope. */
export class CampaignController {
  constructor(private readonly service: CampaignService) {}

  list = async (req: Request, res: Response): Promise<void> => {
    const offers = await this.service.listLiveOffers(localeOf(req));
    setPublicCache(res, 30);
    sendSuccess(res, offers, { meta: { count: offers.length } });
  };

  getById = async (req: Request, res: Response): Promise<void> => {
    const { params } = validated(req, getCampaignSchema);
    const offer = await this.service.getOffer(params.id, localeOf(req));
    setPublicCache(res, 30);
    sendSuccess(res, offer);
  };
}
