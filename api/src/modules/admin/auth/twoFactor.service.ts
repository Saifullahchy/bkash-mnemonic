import { randomInt } from "node:crypto";
import { AppError, ConflictError } from "../../../core/errors/AppError.js";
import type { ChallengeTokens, LoginChallenge } from "../../../core/security/challengeTokens.js";
import type { SecretBox } from "../../../core/security/secretBox.js";
import { generateTotpSecret, matchTotpStep, totpUri } from "../../../core/security/totp.js";
import type { Clock } from "../../../core/utils/clock.js";
import type { AdminRecord } from "../admin.model.js";
import type { AdminRepository } from "../admin.repository.js";
import type { AuditLogService, RequestContext } from "../audit/auditLog.service.js";
import {
  AccountLockedError,
  LOCK_DURATION_MS,
  MAX_FAILED_LOGINS,
  type AdminAuthService,
  type AdminDto,
  type AdminSession,
} from "./adminAuth.service.js";

export const BACKUP_CODE_COUNT = 10;
/** No 0/O, 1/I/L: the codes are read off paper and typed by hand. */
const BACKUP_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const BACKUP_CODE_LENGTH = 10;

/** The password step is too old, or the account changed since: start again. */
export class ChallengeExpiredError extends AppError {
  constructor() {
    super("Your sign-in timed out. Please sign in again.", 401, "TWO_FACTOR_SESSION_EXPIRED");
  }
}

export class InvalidCodeError extends AppError {
  constructor() {
    super(
      "That code is not right. Check your authenticator app and try again.",
      401,
      "INVALID_CODE",
    );
  }
}

export interface TwoFactorStatus {
  enabled: boolean;
  enabledAt: string | null;
  backupCodesLeft: number;
}

function newBackupCode(): string {
  let code = "";
  for (let i = 0; i < BACKUP_CODE_LENGTH; i++) {
    code += BACKUP_ALPHABET[randomInt(BACKUP_ALPHABET.length)];
  }
  return `${code.slice(0, 5)}-${code.slice(5)}`;
}

/** Same code however it was typed: spaces, dashes and case do not matter. */
const normalizeBackupCode = (code: string) => code.replace(/[^a-z0-9]/gi, "").toUpperCase();
const isTotpCode = (code: string) => /^\d{6}$/.test(code);

/**
 * The second sign-in step: an authenticator app (TOTP) with one-time backup codes.
 * Everything before a session exists is driven by the login challenge (proof that the
 * password was right a moment ago), never by a session cookie.
 */
export class TwoFactorService {
  constructor(
    private readonly admins: AdminRepository,
    private readonly auth: AdminAuthService,
    private readonly challenges: ChallengeTokens,
    private readonly box: SecretBox,
    private readonly clock: Clock,
    private readonly audit: AuditLogService,
    private readonly issuer: string,
  ) {}

  /** Step "setup", part 1: a new secret to scan. Calling it again replaces the secret. */
  async beginSetup(challengeToken: string | undefined): Promise<{ secret: string; uri: string }> {
    const { admin } = await this.challenged(challengeToken);
    if (admin.totpEnabledAt) throw new ConflictError("An authenticator is already set up");

    const secret = generateTotpSecret();
    await this.admins.setPendingTotpSecret(admin._id.toString(), this.box.encrypt(secret));
    return { secret, uri: totpUri(this.issuer, admin.email, secret) };
  }

  /**
   * Step "setup", part 2: a code from the app proves the secret was scanned. Turns the
   * second step on, signs the admin in and returns the backup codes (shown once).
   */
  async enable(
    challengeToken: string | undefined,
    code: string,
    context: RequestContext,
  ): Promise<{ session: AdminSession; backupCodes: string[] }> {
    const { admin, challenge } = await this.challenged(challengeToken);
    if (admin.totpEnabledAt) throw new ConflictError("An authenticator is already set up");
    const pending = admin.totpPendingSecret;
    const secret = pending ? this.box.decrypt(pending) : null;
    if (!pending || !secret) throw new ConflictError("Start the authenticator setup first");

    const now = this.clock.now();
    const step = matchTotpStep(secret, code, now);
    if (step === null) return this.refuse(admin, "WRONG_CODE", context);

    const backupCodes = Array.from({ length: BACKUP_CODE_COUNT }, newBackupCode);
    const enabled = await this.admins.enableTotp({
      id: admin._id.toString(),
      encryptedSecret: pending,
      step,
      backupCodeHashes: backupCodes.map((c) => this.box.fingerprint(normalizeBackupCode(c))),
      now,
    });
    if (!enabled) throw new ConflictError("The setup changed in another window. Start it again.");

    await this.record(admin, "auth.2fa_enabled", context);
    const session = await this.auth.issueSession(
      { ...admin, totpEnabledAt: now },
      challenge.remember,
      context,
    );
    return { session, backupCodes };
  }

  /** Step "code": a code from the app, or a backup code, finishes the sign-in. */
  async verify(
    challengeToken: string | undefined,
    code: string,
    context: RequestContext,
  ): Promise<AdminSession> {
    const { admin, challenge } = await this.challenged(challengeToken);
    if (!admin.totpEnabledAt) throw new ConflictError("Set up your authenticator first");

    const usedBackupCode = !isTotpCode(code);
    if (usedBackupCode) {
      const hash = this.box.fingerprint(normalizeBackupCode(code));
      const spent = await this.admins.consumeBackupCode(
        admin._id.toString(),
        hash,
        this.clock.now(),
      );
      if (!spent) return this.refuse(admin, "WRONG_CODE", context);
    } else {
      await this.acceptTotp(admin, code, context);
    }
    return this.auth.issueSession(
      admin,
      challenge.remember,
      context,
      usedBackupCode ? "BACKUP_CODE" : null,
    );
  }

  async status(adminId: string): Promise<TwoFactorStatus> {
    const admin = await this.admins.findByIdWithTwoFactor(adminId);
    return {
      enabled: Boolean(admin?.totpEnabledAt),
      enabledAt: admin?.totpEnabledAt?.toISOString() ?? null,
      backupCodesLeft: (admin?.backupCodes ?? []).filter((c) => !c.usedAt).length,
    };
  }

  /** A fresh set of backup codes for a signed-in admin; the old ones stop working. */
  async regenerateBackupCodes(
    me: AdminDto,
    code: string,
    context: RequestContext,
  ): Promise<string[]> {
    const admin = await this.admins.findByIdWithTwoFactor(me.id);
    if (!admin?.totpEnabledAt) throw new ConflictError("Set up your authenticator first");
    this.assertNotLocked(admin);
    await this.acceptTotp(admin, code, context);

    const backupCodes = Array.from({ length: BACKUP_CODE_COUNT }, newBackupCode);
    await this.admins.replaceBackupCodes(
      me.id,
      backupCodes.map((c) => this.box.fingerprint(normalizeBackupCode(c))),
    );
    await this.record(admin, "auth.backup_codes_regenerated", context);
    return backupCodes;
  }

  /** Accepts a code from the app exactly once, or refuses the request. */
  private async acceptTotp(admin: AdminRecord, code: string, context: RequestContext) {
    const secret = admin.totpSecret ? this.box.decrypt(admin.totpSecret) : null;
    // A secret we cannot read (ADMIN_2FA_KEY changed) can never match: treat as wrong.
    const step = secret ? matchTotpStep(secret, code, this.clock.now()) : null;
    if (step === null) return this.refuse(admin, "WRONG_CODE", context);
    if (!(await this.admins.consumeTotpStep(admin._id.toString(), step))) {
      return this.refuse(admin, "CODE_ALREADY_USED", context);
    }
  }

  /** The admin a login challenge belongs to, if it is still good for the second step. */
  private async challenged(
    token: string | undefined,
  ): Promise<{ admin: AdminRecord; challenge: LoginChallenge }> {
    const challenge = await this.challenges.verify(token);
    const admin = challenge ? await this.admins.findByIdWithTwoFactor(challenge.adminId) : null;
    if (!challenge || !admin?.isActive || (admin.sessionVersion ?? 0) !== challenge.version) {
      throw new ChallengeExpiredError();
    }
    this.assertNotLocked(admin);
    return { admin, challenge };
  }

  private assertNotLocked(admin: AdminRecord): void {
    if (admin.lockedUntil && admin.lockedUntil > this.clock.now()) throw new AccountLockedError();
  }

  /** Wrong codes count towards the same lockout as wrong passwords. */
  private async refuse(
    admin: AdminRecord,
    reason: string,
    context: RequestContext,
  ): Promise<never> {
    await this.admins.recordFailedLogin(
      admin._id,
      this.clock.now(),
      MAX_FAILED_LOGINS,
      LOCK_DURATION_MS,
    );
    const error = new InvalidCodeError();
    await this.record(admin, "auth.2fa", context, {
      outcome: "failure",
      status: error.statusCode,
      reason,
    });
    throw error;
  }

  private record(
    admin: AdminRecord,
    action: string,
    context: RequestContext,
    result: { outcome: "success" | "failure"; status: number; reason?: string } = {
      outcome: "success",
      status: 200,
    },
  ): Promise<void> {
    return this.audit.record({
      actor: { id: admin._id.toString(), email: admin.email, name: admin.name },
      action,
      outcome: result.outcome,
      method: "POST",
      path: "/v1/admin/auth/2fa",
      status: result.status,
      reason: result.reason ?? null,
      context,
    });
  }
}
