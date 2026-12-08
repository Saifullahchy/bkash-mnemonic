import { Schema, model, type Types } from "mongoose";

export const AUDIT_OUTCOMES = ["success", "failure"] as const;
export type AuditOutcome = (typeof AUDIT_OUTCOMES)[number];

/** How long entries are kept before MongoDB removes them. */
export const AUDIT_RETENTION_DAYS = 365;

/**
 * One thing an admin did (or tried to do) in the panel: sign-ins and every change.
 * Written once and never updated; there is no API to edit or delete entries.
 */
export interface AuditLog {
  /** Null for a sign-in attempt with an email that matches no account. */
  adminId: Types.ObjectId | null;
  /** Copied at the time, so the entry still reads right after a rename or removal. */
  adminEmail: string;
  adminName: string;
  /** "<area>.<verb>", e.g. "auth.login", "campaigns.publish". */
  action: string;
  outcome: AuditOutcome;
  /** HTTP method and path with ids replaced by ":id" (no query string, no body). */
  method: string;
  path: string;
  status: number;
  /** The record the action was about, when the path names one. */
  targetId: string | null;
  /** Short machine-readable reason for a failure, e.g. "INVALID_CREDENTIALS". */
  reason: string | null;
  ip: string;
  userAgent: string;
  requestId: string | null;
  createdAt: Date;
}

const auditLogSchema = new Schema<AuditLog>(
  {
    adminId: { type: Schema.Types.ObjectId, ref: "Admin", default: null },
    adminEmail: { type: String, default: "", maxlength: 120 },
    adminName: { type: String, default: "", maxlength: 80 },
    action: { type: String, required: true, maxlength: 80 },
    outcome: { type: String, enum: AUDIT_OUTCOMES, required: true },
    method: { type: String, required: true, maxlength: 10 },
    path: { type: String, required: true, maxlength: 200 },
    status: { type: Number, required: true },
    targetId: { type: String, default: null, maxlength: 64 },
    reason: { type: String, default: null, maxlength: 80 },
    ip: { type: String, default: "", maxlength: 64 },
    userAgent: { type: String, default: "", maxlength: 300 },
    requestId: { type: String, default: null, maxlength: 64 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

// Newest-first listing, alone and narrowed to one person or one action.
auditLogSchema.index(
  { createdAt: -1 },
  { expireAfterSeconds: AUDIT_RETENTION_DAYS * 24 * 60 * 60 },
);
auditLogSchema.index({ adminId: 1, createdAt: -1 });
auditLogSchema.index({ action: 1, createdAt: -1 });

export type AuditLogRecord = AuditLog & { _id: Types.ObjectId };

export const AuditLogModel = model<AuditLog>("AdminAuditLog", auditLogSchema);
