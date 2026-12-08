import type { Request, RequestHandler } from "express";
import { requestContext, type AuditLogService } from "./auditLog.service.js";

const ADMIN_PREFIX = "/v1/admin/";
const OBJECT_ID = /^[a-f0-9]{24}$/i;
const VERBS: Record<string, string> = {
  POST: "create",
  PUT: "update",
  PATCH: "update",
  DELETE: "delete",
};
/** Read-only pages under /exports; every other GET there hands data out of the system. */
const EXPORT_READS = new Set(["summary", "history", "schedule"]);

export interface DescribedRequest {
  /** "<area>.<verb>", e.g. "campaigns.publish". */
  action: string;
  /** Path with ids replaced by ":id". */
  path: string;
  targetId: string | null;
}

/**
 * Names an admin request from its method and path alone, so a new route is logged
 * without anyone remembering to add it. Returns null for requests that only read.
 *
 *   PATCH  /v1/admin/campaigns/<id>          -> campaigns.update
 *   POST   /v1/admin/campaigns/<id>/publish  -> campaigns.publish
 *   DELETE /v1/admin/homepage/images/<id>    -> homepage.images.delete
 *   GET    /v1/admin/exports/participants    -> exports.download
 */
export function describeAdminRequest(method: string, url: string): DescribedRequest | null {
  const pathname = url.split("?")[0] ?? "";
  if (!pathname.startsWith(ADMIN_PREFIX)) return null;
  const segments = pathname.slice(ADMIN_PREFIX.length).split("/").filter(Boolean);
  const area = segments[0];
  if (!area) return null;

  const ids = segments.filter((segment) => OBJECT_ID.test(segment));
  const words = segments.slice(1).filter((segment) => !OBJECT_ID.test(segment));
  const path = ADMIN_PREFIX + segments.map((s) => (OBJECT_ID.test(s) ? ":id" : s)).join("/");
  const targetId = ids[0] ?? null;

  if (method === "GET") {
    if (area !== "exports" || (words[0] && EXPORT_READS.has(words[0]))) return null;
    return { action: "exports.download", path, targetId };
  }
  const verb = VERBS[method];
  if (!verb) return null;

  // A trailing word after an id is the action itself ("…/<id>/publish"); words before
  // an id, or with no id at all, name what is being changed ("homepage/images/<id>").
  const last = segments[segments.length - 1];
  const endsWithAction = ids.length > 0 && last !== undefined && !OBJECT_ID.test(last);
  const action = endsWithAction ? [area, ...words].join(".") : [area, ...words, verb].join(".");
  return { action, path, targetId };
}

/**
 * Records every changing request (and every export download) made by a signed-in
 * admin, once the response is sent, with its outcome. Mount after requireAdmin.
 * Request bodies are never stored: they can hold passwords and personal data.
 */
export function createAuditTrail(audit: AuditLogService): RequestHandler {
  return (req: Request, res, next) => {
    const described = describeAdminRequest(req.method, req.originalUrl);
    const admin = req.admin;
    if (!described || !admin) {
      next();
      return;
    }
    const context = requestContext(req);
    res.on("finish", () => {
      void audit.record({
        actor: { id: admin.id, email: admin.email, name: admin.name },
        action: described.action,
        outcome: res.statusCode < 400 ? "success" : "failure",
        method: req.method,
        path: described.path,
        status: res.statusCode,
        targetId: described.targetId,
        context,
      });
    });
    next();
  };
}
