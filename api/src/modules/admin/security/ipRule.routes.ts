import { Router, type Request, type RequestHandler, type Response } from "express";
import { z } from "zod";
import { AppError } from "../../../core/errors/AppError.js";
import { sendSuccess } from "../../../core/http/apiResponse.js";
import { setNoStore } from "../../../core/http/cache.js";
import { currentAdmin, type AdminAuthMiddleware } from "../../../middlewares/adminAuth.js";
import { validate, validated } from "../../../middlewares/validate.js";
import { requestContext, type AuditLogService } from "../audit/auditLog.service.js";
import { IP_RULE_KINDS } from "./ipRule.model.js";
import type { IpRuleService } from "./ipRule.service.js";

const addRuleSchema = {
  body: z
    .object({
      kind: z.enum(IP_RULE_KINDS),
      range: z.string().trim().min(1, "Enter an IP address").max(64),
      note: z.string().trim().max(120).default(""),
    })
    .strict(),
};
const ruleSchema = { params: z.object({ id: z.string().max(64) }) };
const allowlistSchema = { body: z.object({ enabled: z.boolean() }).strict() };

export class IpAccessDeniedError extends AppError {
  constructor(blocked: boolean) {
    super(
      blocked
        ? "The admin panel is not available from your network."
        : "The admin panel is only available from approved networks.",
      403,
      blocked ? "IP_BLOCKED" : "IP_NOT_ALLOWED",
    );
  }
}

/**
 * Refuses the whole admin API (sign-in included) to blocked addresses and, when the
 * allowed list is on, to everything not on it. Mount first on the admin router.
 */
export function createAdminIpGate(rules: IpRuleService, audit: AuditLogService): RequestHandler {
  // A refused address retries; one log entry a minute per address is enough.
  const reported = new Map<string, number>();
  return async (req, _res, next) => {
    const verdict = await rules.check(req.ip ?? "");
    if (verdict === "ok") {
      next();
      return;
    }
    const error = new IpAccessDeniedError(verdict === "blocked");
    const context = requestContext(req);
    if ((reported.get(context.ip) ?? 0) < Date.now() - 60_000) {
      if (reported.size > 1000) reported.clear();
      reported.set(context.ip, Date.now());
      await audit.record({
        actor: { id: null, email: "", name: "" },
        action: "security.ip_refused",
        outcome: "failure",
        method: req.method,
        path: "/v1/admin",
        status: error.statusCode,
        reason: error.code,
        context,
      });
    }
    throw error;
  };
}

export class IpRuleController {
  constructor(private readonly service: IpRuleService) {}

  overview = async (req: Request, res: Response): Promise<void> => {
    setNoStore(res);
    sendSuccess(res, await this.service.overview(req.ip ?? ""));
  };

  add = async (req: Request, res: Response): Promise<void> => {
    const { body } = validated(req, addRuleSchema);
    const rule = await this.service.addRule(currentAdmin(req), req.ip ?? "", body);
    sendSuccess(res, rule, { status: 201 });
  };

  remove = async (req: Request, res: Response): Promise<void> => {
    const { params } = validated(req, ruleSchema);
    await this.service.removeRule(req.ip ?? "", params.id);
    sendSuccess(res, { removed: true });
  };

  setAllowlist = async (req: Request, res: Response): Promise<void> => {
    const { body } = validated(req, allowlistSchema);
    await this.service.setAllowlist(req.ip ?? "", body.enabled);
    sendSuccess(res, await this.service.overview(req.ip ?? ""));
  };
}

/** Mounted at /v1/admin/security behind requireAdmin. Super admins only. */
export function createSecurityRouter(
  controller: IpRuleController,
  auth: AdminAuthMiddleware,
): Router {
  const router = Router();
  router.use(auth.requireRole("super_admin"));
  router.get("/ip-rules", controller.overview);
  router.post("/ip-rules", validate(addRuleSchema), controller.add);
  router.delete("/ip-rules/:id", validate(ruleSchema), controller.remove);
  router.put("/allowlist", validate(allowlistSchema), controller.setAllowlist);
  return router;
}
