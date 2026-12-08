import { Router } from "express";
import type { Container } from "../container.js";
import { createAuditLogRouter } from "../modules/admin/audit/auditLog.routes.js";
import { createAdminAuthRouter } from "../modules/admin/auth/adminAuth.routes.js";
import { createAdminCampaignRouter } from "../modules/admin/campaigns/adminCampaign.routes.js";
import { createAdminContentRouter } from "../modules/admin/content/adminContent.routes.js";
import { createExportsRouter } from "../modules/admin/exports/exports.routes.js";
import { createDashboardRouter } from "../modules/admin/dashboard/dashboard.routes.js";
import { createAdminHomepageRouter } from "../modules/homepage/homepage.routes.js";
import { createAdminMerchantRouter } from "../modules/admin/merchants/adminMerchant.routes.js";
import { createLeaderboardRouter } from "../modules/admin/leaderboard/leaderboard.routes.js";
import { createSecurityRouter } from "../modules/admin/security/ipRule.routes.js";
import { createTeamRouter } from "../modules/admin/team/team.routes.js";
import { createAdminOtpRouter } from "../modules/otp/adminOtp.routes.js";
import { createParticipantsRouter } from "../modules/admin/participants/participants.routes.js";

/**
 * Admin API for admin.offer-finder.com, mounted at /v1/admin.
 * Everything except login/logout requires an active admin session.
 */
export function createAdminRouter({ controllers, middleware, config }: Container): Router {
  const router = Router();
  // Before anything else, sign-in included: refused addresses learn nothing.
  router.use(middleware.adminIpGate);
  // Sign-in and sign-out write their own audit entries (they know the real reason).
  router.use("/auth", createAdminAuthRouter(controllers.adminAuth, middleware.adminAuth, config));

  router.use(middleware.adminAuth.requireAdmin);
  // A temporary password opens nothing but /auth (where it is changed).
  router.use(middleware.adminAuth.requireOwnPassword);
  // Every change below is written to the audit log, whatever its outcome.
  router.use(middleware.adminAuditTrail);
  router.use("/audit-logs", createAuditLogRouter(controllers.auditLogs));
  router.use("/security", createSecurityRouter(controllers.security, middleware.adminAuth));
  router.use("/team", createTeamRouter(controllers.team, middleware.adminAuth));
  router.use("/dashboard", createDashboardRouter(controllers.dashboard));
  router.use("/campaigns", createLeaderboardRouter(controllers.leaderboard, middleware.adminAuth));
  router.use(
    "/campaigns",
    createAdminCampaignRouter(controllers.adminCampaigns, middleware.adminAuth),
  );
  router.use("/homepage", createAdminHomepageRouter(controllers.homepage, middleware.adminAuth));
  router.use("/merchants", createAdminMerchantRouter(controllers.adminMerchants));
  router.use("/content", createAdminContentRouter(controllers.adminContent, middleware.adminAuth));
  router.use("/otp", createAdminOtpRouter(controllers.adminOtp, middleware.adminAuth));
  router.use("/exports", createExportsRouter(controllers.exports, middleware.adminAuth, config));
  router.use(createParticipantsRouter(controllers.participants, middleware.adminAuth));
  return router;
}
