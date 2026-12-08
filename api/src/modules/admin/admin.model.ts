import { Schema, model, type Types } from "mongoose";

/**
 * Highest first. "super_admin" can do everything an "admin" can, plus manage the team
 * and read everyone's audit log; "support" is read-only.
 */
export const ADMIN_ROLES = ["super_admin", "admin", "support"] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

/** True when `role` is `required` or a role above it. */
export function hasRole(role: AdminRole, required: AdminRole): boolean {
  return ADMIN_ROLES.indexOf(role) <= ADMIN_ROLES.indexOf(required);
}

export interface Admin {
  name: string;
  email: string;
  passwordHash: string;
  role: AdminRole;
  isActive: boolean;
  lastLoginAt: Date | null;
  failedLoginAttempts: number;
  lockedUntil: Date | null;
  /**
   * Stamped into every session token. Raising it signs the account out everywhere:
   * tokens carrying an older number stop working on their next request.
   */
  sessionVersion: number;
  /** Signed in with a password someone else has seen: must pick a new one before anything else. */
  mustChangePassword: boolean;

  /** Authenticator app (TOTP). Set = the second sign-in step is on for this account. */
  totpEnabledAt: Date | null;
  /** The shared secret, encrypted (core/security/secretBox.ts). */
  totpSecret: string | null;
  /** A secret shown during setup but not yet confirmed with a code. */
  totpPendingSecret: string | null;
  /** Last 30-second step a code was accepted for; a code is never accepted twice. */
  totpLastStep: number;
  /** One-time codes for when the phone is lost. Only keyed fingerprints are stored. */
  backupCodes: { hash: string; usedAt: Date | null }[];
}

const adminSchema = new Schema<Admin>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 120 },
    /** scrypt hash (core/security/passwords.ts); never returned unless explicitly selected. */
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ADMIN_ROLES, default: "support" },
    isActive: { type: Boolean, default: true },

    lastLoginAt: { type: Date, default: null },
    /** Brute-force protection (phase 5). */
    failedLoginAttempts: { type: Number, default: 0 },
    lockedUntil: { type: Date, default: null },
    sessionVersion: { type: Number, default: 0 },
    mustChangePassword: { type: Boolean, default: false },

    totpEnabledAt: { type: Date, default: null },
    totpSecret: { type: String, default: null, select: false },
    totpPendingSecret: { type: String, default: null, select: false },
    totpLastStep: { type: Number, default: 0 },
    backupCodes: {
      type: [
        {
          _id: false,
          hash: { type: String, required: true },
          usedAt: { type: Date, default: null },
        },
      ],
      default: [],
      select: false,
    },
  },
  { timestamps: true },
);

adminSchema.index({ email: 1 }, { unique: true });

export type AdminRecord = Admin & { _id: Types.ObjectId; createdAt: Date; updatedAt: Date };

export const AdminModel = model<Admin>("Admin", adminSchema);
