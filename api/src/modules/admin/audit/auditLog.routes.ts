import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { sendSuccess } from "../../../core/http/apiResponse.js";
import { setNoStore } from "../../../core/http/cache.js";
import { currentAdmin } from "../../../middlewares/adminAuth.js";
import { validate, validated } from "../../../middlewares/validate.js";
import { hasRole } from "../admin.model.js";
import { AUDIT_OUTCOMES } from "./auditLog.model.js";
import type { AuditLogService } from "./auditLog.service.js";

const listAuditLogsSchema = {
  query: z
    .object({
      adminId: z.string().trim().max(64).optional(),
      action: z.string().trim().max(80).optional(),
      /** First part of the action: "auth", "campaigns", "team"… */
      area: z
        .string()
        .trim()
        .regex(/^[a-z0-9-]{1,40}$/)
        .optional(),
      outcome: z.enum(AUDIT_OUTCOMES).optional(),
      ip: z.string().trim().max(64).optional(),
      from: z.coerce.date().optional(),
      to: z.coerce.date().optional(),
      page: z.coerce.number().int().min(1).max(10_000).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(50),
    })
    .strict(),
};

export class AuditLogController {
  constructor(private readonly service: AuditLogService) {}

  /** GET /v1/admin/audit-logs */
  list = async (req: Request, res: Response): Promise<void> => {
    const { query } = validated(req, listAuditLogsSchema);
    const me = currentAdmin(req);
    // Only a super admin reads other people's entries; everyone else sees their own,
    // whatever adminId they ask for.
    const adminId = hasRole(me.role, "super_admin") ? query.adminId : me.id;
    const { items, total } = await this.service.list({ ...query, adminId });
    setNoStore(res);
    sendSuccess(res, items, { meta: { page: query.page, limit: query.limit, total } });
  };
}

/** Mounted at /v1/admin/audit-logs behind requireAdmin. Read-only on purpose. */
export function createAuditLogRouter(controller: AuditLogController): Router {
  const router = Router();
  router.get("/", validate(listAuditLogsSchema), controller.list);
  return router;
}
