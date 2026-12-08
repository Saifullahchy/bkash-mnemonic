import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { sendSuccess } from "../../core/http/apiResponse.js";
import { setNoStore } from "../../core/http/cache.js";
import type { AdminAuthMiddleware } from "../../middlewares/adminAuth.js";
import { validate, validated } from "../../middlewares/validate.js";
import { OTP_LANGUAGES, OTP_MESSAGE_MAX_LENGTH, OTP_PLACEHOLDER } from "./otp.model.js";
import type { OtpService } from "./otp.service.js";

const messageSchema = (language: string) =>
  z
    .string()
    .trim()
    .min(1, `Write the ${language} message`)
    .max(
      OTP_MESSAGE_MAX_LENGTH,
      `Keep the ${language} message under ${OTP_MESSAGE_MAX_LENGTH} characters`,
    )
    .refine(
      (text) => text.includes(OTP_PLACEHOLDER),
      `The ${language} message must contain ${OTP_PLACEHOLDER} (where the code goes)`,
    );

export const saveOtpMessagesSchema = {
  body: z
    .object({
      en: messageSchema("English"),
      bn: messageSchema("Bangla"),
      /** Which of the two every login SMS is sent in. */
      language: z.enum(OTP_LANGUAGES),
    })
    .strict(),
};

/** How login codes are delivered right now (set by the server's environment, not here). */
export interface OtpStatus {
  enabled: boolean;
  /** "bulksmsbd" sends real SMS; "log" only writes codes to the server log. */
  driver: "bulksmsbd" | "log";
}

export class AdminOtpController {
  constructor(
    private readonly service: OtpService,
    private readonly status: OtpStatus,
  ) {}

  get = async (_req: Request, res: Response): Promise<void> => {
    setNoStore(res);
    sendSuccess(res, { ...this.status, ...(await this.service.getMessages()) });
  };

  save = async (req: Request, res: Response): Promise<void> => {
    const { body } = validated(req, saveOtpMessagesSchema);
    sendSuccess(res, { ...this.status, ...(await this.service.saveMessages(body)) });
  };
}

/** Mounted at /v1/admin/otp. */
export function createAdminOtpRouter(
  controller: AdminOtpController,
  auth: AdminAuthMiddleware,
): Router {
  const router = Router();
  router.get("/", controller.get);
  router.put("/", auth.requireRole("admin"), validate(saveOtpMessagesSchema), controller.save);
  return router;
}
