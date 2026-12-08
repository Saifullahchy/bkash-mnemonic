import { z } from "zod";
import { bdPhoneSchema } from "../../core/utils/phone.js";

export const phoneLoginSchema = {
  body: z.object({ phone: bdPhoneSchema }).strict(),
};

export const verifyOtpSchema = {
  body: z
    .object({
      phone: bdPhoneSchema,
      code: z
        .string()
        .trim()
        .regex(/^\d{6}$/, "Enter the 6-digit code"),
    })
    .strict(),
};
