import { Router } from "express";
import type { AdminAuthMiddleware } from "../../../middlewares/adminAuth.js";
import { createRateLimiter } from "../../../middlewares/rateLimiter.js";
import { validate } from "../../../middlewares/validate.js";
import type { RouterConfig } from "../../../routes/routerConfig.js";
import {
  adminLoginSchema,
  changePasswordSchema,
  twoFactorCodeSchema,
  type AdminAuthController,
} from "./adminAuth.controller.js";

/** Mounted at /v1/admin/auth. */
export function createAdminAuthRouter(
  controller: AdminAuthController,
  auth: AdminAuthMiddleware,
  config: RouterConfig,
): Router {
  const router = Router();

  // Only failed attempts count, so a team behind one office IP isn't locked out
  // by normal use; per-account lockout (10 failures) is enforced in the service.
  const failedLoginsPerIp = createRateLimiter({
    name: "admin-login-ip",
    enabled: config.rateLimitEnabled,
    store: config.rateLimitStore,
    windowMs: 15 * 60_000,
    limit: 5,
    skipSuccessfulRequests: true,
  });

  router.post("/login", failedLoginsPerIp, validate(adminLoginSchema), controller.login);
  // Second step. Wrong codes are failed sign-ins: same per-IP limit, same account lockout.
  const codeBody = validate(twoFactorCodeSchema);
  router.post("/2fa/setup", failedLoginsPerIp, controller.twoFactorSetup);
  router.post("/2fa/enable", failedLoginsPerIp, codeBody, controller.twoFactorEnable);
  router.post("/2fa/verify", failedLoginsPerIp, codeBody, controller.twoFactorVerify);
  router.get("/2fa", auth.requireAdmin, controller.twoFactorStatus);
  router.post(
    "/2fa/backup-codes",
    auth.requireAdmin,
    failedLoginsPerIp,
    codeBody,
    controller.twoFactorBackupCodes,
  );

  router.post(
    "/password",
    auth.requireAdmin,
    failedLoginsPerIp,
    validate(changePasswordSchema),
    controller.changePassword,
  );
  router.post("/logout", controller.logout);
  router.post("/logout-all", auth.requireAdmin, controller.logoutAll);
  router.get("/me", auth.requireAdmin, controller.me);
  router.get("/sign-ins", auth.requireAdmin, controller.signInPlaces);
  return router;
}
