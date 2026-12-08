import { AppError, BadRequestError } from "../../../core/errors/AppError.js";
import { getDummyHash, hashPassword, verifyPassword } from "../../../core/security/passwords.js";
import type { ChallengeTokens } from "../../../core/security/challengeTokens.js";
import type { SessionTokens } from "../../../core/security/sessionTokens.js";
import type { Clock } from "../../../core/utils/clock.js";
import type { AdminRecord, AdminRole } from "../admin.model.js";
import type { AdminRepository } from "../admin.repository.js";
import type { AuditLogService, RequestContext } from "../audit/auditLog.service.js";

export const MAX_FAILED_LOGINS = 10;
export const LOCK_DURATION_MS = 15 * 60_000;

export interface AdminDto {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  /** Whether sign-in asks this account for an authenticator code. */
  twoFactorEnabled: boolean;
  /** True while the account still has a temporary password. */
  mustChangePassword: boolean;
}

export const toAdminDto = (admin: AdminRecord): AdminDto => ({
  id: admin._id.toString(),
  name: admin.name,
  email: admin.email,
  role: admin.role,
  twoFactorEnabled: Boolean(admin.totpEnabledAt),
  mustChangePassword: Boolean(admin.mustChangePassword),
});

export class WrongCurrentPasswordError extends AppError {
  constructor() {
    super("Your current password is not right.", 400, "WRONG_CURRENT_PASSWORD");
  }
}

/** Same message for unknown email and wrong password (no account enumeration). */
export class InvalidCredentialsError extends AppError {
  constructor() {
    super("Invalid email or password", 401, "INVALID_CREDENTIALS");
  }
}

export class AccountLockedError extends AppError {
  constructor() {
    super("Too many failed attempts. Try again in 15 minutes.", 429, "ACCOUNT_LOCKED");
  }
}

export interface AdminSession {
  admin: AdminDto;
  token: string;
  /** Cookie lifetime; undefined = browser-session cookie. */
  cookieMaxAgeMs: number | undefined;
}

/**
 * What a correct password leads to: a session, or the second step. "code" = enter a
 * code from the authenticator app; "setup" = no authenticator yet, set one up first.
 */
export type AdminLoginResult =
  | ({ kind: "session" } & AdminSession)
  | { kind: "challenge"; step: "code" | "setup"; challengeToken: string };

const LOGIN_PATH = "/v1/admin/auth/login";

export class AdminAuthService {
  constructor(
    private readonly admins: AdminRepository,
    private readonly tokens: SessionTokens,
    private readonly challenges: ChallengeTokens,
    private readonly clock: Clock,
    private readonly rememberDays: number,
    private readonly twoFactorRequired: boolean,
    private readonly audit: AuditLogService,
  ) {}

  async login(
    email: string,
    password: string,
    remember: boolean,
    context: RequestContext,
  ): Promise<AdminLoginResult> {
    const now = this.clock.now();
    const admin = await this.admins.findByEmailWithPassword(email);

    /** The audit log keeps the real reason; the caller still gets the same vague error. */
    const refuse = async (error: AppError, reason: string): Promise<never> => {
      await this.audit.record({
        actor: { id: admin?._id.toString() ?? null, email, name: admin?.name ?? "" },
        action: "auth.login",
        outcome: "failure",
        method: "POST",
        path: LOGIN_PATH,
        status: error.statusCode,
        reason,
        context,
      });
      throw error;
    };

    if (!admin) {
      await verifyPassword(password, await getDummyHash()); // equalise timing
      return refuse(new InvalidCredentialsError(), "UNKNOWN_EMAIL");
    }
    if (admin.lockedUntil && admin.lockedUntil > now) {
      return refuse(new AccountLockedError(), "ACCOUNT_LOCKED");
    }

    const valid = await verifyPassword(password, admin.passwordHash);
    if (!valid) {
      await this.admins.recordFailedLogin(admin._id, now, MAX_FAILED_LOGINS, LOCK_DURATION_MS);
      return refuse(new InvalidCredentialsError(), "WRONG_PASSWORD");
    }
    if (!admin.isActive) return refuse(new InvalidCredentialsError(), "ACCOUNT_DISABLED");

    if (admin.totpEnabledAt || this.twoFactorRequired) {
      // Not signed in yet: the failed-attempt count is only cleared once the second
      // step succeeds, so a known password cannot be used to guess codes without limit.
      const challengeToken = await this.challenges.sign({
        adminId: admin._id.toString(),
        version: admin.sessionVersion ?? 0,
        remember,
      });
      return { kind: "challenge", step: admin.totpEnabledAt ? "code" : "setup", challengeToken };
    }
    return { kind: "session", ...(await this.issueSession(admin, remember, context)) };
  }

  /**
   * Signs the admin in: the last step of every sign-in, whichever steps came before.
   * `reason` notes anything unusual about how they got here (e.g. a backup code).
   */
  async issueSession(
    admin: AdminRecord,
    remember: boolean,
    context: RequestContext,
    reason: string | null = null,
  ): Promise<AdminSession> {
    await this.admins.recordSuccessfulLogin(admin._id, this.clock.now());
    const rememberSeconds = this.rememberDays * 24 * 60 * 60;
    const token = await this.tokens.signSubject(
      admin._id.toString(),
      remember ? rememberSeconds : undefined,
      admin.sessionVersion ?? 0,
    );
    await this.audit.record({
      actor: this.actorOf(admin),
      action: "auth.login",
      outcome: "success",
      method: "POST",
      path: LOGIN_PATH,
      status: 200,
      reason,
      context,
    });
    return {
      admin: toAdminDto(admin),
      token,
      cookieMaxAgeMs: remember ? rememberSeconds * 1000 : undefined,
    };
  }

  /**
   * The admin a session token belongs to, re-checked on every request so that
   * deactivating an account, or signing it out everywhere, takes effect at once.
   */
  async getActiveAdmin(id: string, sessionVersion: number): Promise<AdminRecord | null> {
    const admin = await this.admins.findById(id);
    if (!admin?.isActive) return null;
    return (admin.sessionVersion ?? 0) === sessionVersion ? admin : null;
  }

  /** Records who signed out. The cookie may already be expired or missing: then nothing is logged. */
  async logout(token: string | undefined, context: RequestContext): Promise<void> {
    const claims = await this.tokens.verifySubject(token);
    const admin = claims ? await this.admins.findById(claims.subjectId) : null;
    if (!admin) return;
    await this.audit.record({
      actor: this.actorOf(admin),
      action: "auth.logout",
      outcome: "success",
      method: "POST",
      path: "/v1/admin/auth/logout",
      status: 200,
      context,
    });
  }

  /** Ends every session of this account, on every device, including the current one. */
  async signOutEverywhere(admin: AdminDto, context: RequestContext): Promise<void> {
    await this.admins.bumpSessionVersion(admin.id);
    await this.audit.record({
      actor: { id: admin.id, email: admin.email, name: admin.name },
      action: "auth.logout_all",
      outcome: "success",
      method: "POST",
      path: "/v1/admin/auth/logout-all",
      status: 200,
      context,
    });
  }

  /**
   * Changes the signed-in admin's own password. Every other session of the account
   * ends; the caller gets a fresh one for this browser.
   */
  async changePassword(
    me: AdminDto,
    currentPassword: string,
    newPassword: string,
    context: RequestContext,
  ): Promise<AdminSession> {
    const admin = await this.admins.findByIdWithPassword(me.id);
    if (!admin?.isActive) throw new InvalidCredentialsError();
    const now = this.clock.now();
    if (admin.lockedUntil && admin.lockedUntil > now) throw new AccountLockedError();

    const record = (outcome: "success" | "failure", status: number, reason: string | null) =>
      this.audit.record({
        actor: this.actorOf(admin),
        action: "auth.password_changed",
        outcome,
        method: "POST",
        path: "/v1/admin/auth/password",
        status,
        reason,
        context,
      });

    if (!(await verifyPassword(currentPassword, admin.passwordHash))) {
      await this.admins.recordFailedLogin(admin._id, now, MAX_FAILED_LOGINS, LOCK_DURATION_MS);
      await record("failure", 400, "WRONG_PASSWORD");
      throw new WrongCurrentPasswordError();
    }
    if (currentPassword === newPassword) {
      throw new BadRequestError("Choose a password different from your current one.");
    }

    await this.admins.setPassword(me.id, await hashPassword(newPassword), false);
    await record("success", 200, null);
    const version = (admin.sessionVersion ?? 0) + 1;
    return {
      admin: { ...toAdminDto(admin), mustChangePassword: false },
      token: await this.tokens.signSubject(me.id, undefined, version),
      cookieMaxAgeMs: undefined,
    };
  }

  private actorOf(admin: AdminRecord) {
    return { id: admin._id.toString(), email: admin.email, name: admin.name };
  }
}
