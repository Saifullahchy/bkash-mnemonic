import type { Request } from "express";
import { isValidObjectId, Types } from "mongoose";
import { logger } from "../../../config/logger.js";
import { AuditLogModel, type AuditLogRecord, type AuditOutcome } from "./auditLog.model.js";

/** Where a request came from; taken once at the edge and passed to services. */
export interface RequestContext {
  ip: string;
  userAgent: string;
  requestId: string | null;
}

export function requestContext(req: Request): RequestContext {
  return {
    ip: req.ip ?? "",
    userAgent: (req.get("user-agent") ?? "").slice(0, 300),
    requestId: typeof req.id === "string" ? req.id : null,
  };
}

export interface AuditActor {
  id: string | null;
  email: string;
  name: string;
}

export interface AuditEntry {
  actor: AuditActor;
  action: string;
  outcome: AuditOutcome;
  method: string;
  path: string;
  status: number;
  targetId?: string | null;
  reason?: string | null;
  context: RequestContext;
}

export interface AuditLogDto {
  id: string;
  at: string;
  admin: { id: string | null; email: string; name: string };
  action: string;
  outcome: AuditOutcome;
  method: string;
  path: string;
  status: number;
  targetId: string | null;
  reason: string | null;
  ip: string;
  userAgent: string;
}

export interface AuditLogFilter {
  adminId?: string;
  action?: string;
  /** Every action of one area, e.g. "auth" matches "auth.login" and "auth.2fa". */
  area?: string;
  outcome?: AuditOutcome;
  ip?: string;
  from?: Date;
  to?: Date;
  page: number;
  limit: number;
}

const toDto = (log: AuditLogRecord): AuditLogDto => ({
  id: log._id.toString(),
  at: log.createdAt.toISOString(),
  admin: { id: log.adminId?.toString() ?? null, email: log.adminEmail, name: log.adminName },
  action: log.action,
  outcome: log.outcome,
  method: log.method,
  path: log.path,
  status: log.status,
  targetId: log.targetId,
  reason: log.reason,
  ip: log.ip,
  userAgent: log.userAgent,
});

export class AuditLogService {
  /**
   * Saves one entry. Never throws: a logging problem must not fail (or roll back) the
   * action it describes, so it is reported to the server log instead.
   */
  async record(entry: AuditEntry): Promise<void> {
    try {
      await AuditLogModel.create({
        adminId:
          entry.actor.id && isValidObjectId(entry.actor.id)
            ? new Types.ObjectId(entry.actor.id)
            : null,
        adminEmail: entry.actor.email.slice(0, 120),
        adminName: entry.actor.name.slice(0, 80),
        action: entry.action,
        outcome: entry.outcome,
        method: entry.method,
        path: entry.path.slice(0, 200),
        status: entry.status,
        targetId: entry.targetId ?? null,
        reason: entry.reason ?? null,
        ip: entry.context.ip,
        userAgent: entry.context.userAgent,
        requestId: entry.context.requestId,
      });
    } catch (error) {
      logger.error({ err: error, action: entry.action }, "Could not write admin audit log");
    }
  }

  async list(filter: AuditLogFilter): Promise<{ items: AuditLogDto[]; total: number }> {
    const query: Record<string, unknown> = {};
    if (filter.adminId) {
      // An id that cannot exist matches nothing (instead of matching everything).
      if (!isValidObjectId(filter.adminId)) return { items: [], total: 0 };
      query.adminId = new Types.ObjectId(filter.adminId);
    }
    if (filter.action) query.action = filter.action;
    // The route only lets [a-z0-9-] through, so this is a plain anchored prefix.
    else if (filter.area) query.action = new RegExp(`^${filter.area}\\.`);
    if (filter.outcome) query.outcome = filter.outcome;
    if (filter.ip) query.ip = filter.ip;
    if (filter.from || filter.to) {
      query.createdAt = {
        ...(filter.from ? { $gte: filter.from } : {}),
        ...(filter.to ? { $lte: filter.to } : {}),
      };
    }

    const [items, total] = await Promise.all([
      AuditLogModel.find(query)
        .sort({ createdAt: -1, _id: -1 })
        .skip((filter.page - 1) * filter.limit)
        .limit(filter.limit)
        .lean<AuditLogRecord[]>()
        .exec(),
      AuditLogModel.countDocuments(query).exec(),
    ]);
    return { items: items.map(toDto), total };
  }
}
