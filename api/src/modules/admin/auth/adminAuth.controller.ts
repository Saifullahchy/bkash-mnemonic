import type { Request, Response } from "express";
import { z } from "zod";
import { sendSuccess } from "../../../core/http/apiResponse.js";
import { setNoStore } from "../../../core/http/cache.js";
import {
  ADMIN_CHALLENGE_COOKIE,
  ADMIN_SESSION_COOKIE,
  adminCookieOptions,
  readCookie,
} from "../../../core/http/cookies.js";
import { currentAdmin } from "../../../middlewares/adminAuth.js";
import { validated } from "../../../middlewares/validate.js";
import { requestContext } from "../audit/auditLog.service.js";
import type { AdminAuthService, AdminSession } from "./adminAuth.service.js";
import type { SignInService } from "../signIns/signIn.service.js";
import type { TwoFactorService } from "./twoFactor.service.js";

export const adminLoginSchema = {
  body: z
    .object({
      email: z.email().max(120).trim().toLowerCase(),
      password: z.string().min(1).max(200),
      remember: z.boolean().default(false),
    })
    .strict(),
};

/** A 6-digit authenticator code, or a backup code; spaces are ignored. */
const code = z
  .string()
  .max(40)
  .transform((value) => value.replace(/\s+/g, ""))
  .pipe(z.string().min(6).max(20));

export const changePasswordSchema = {
  body: z
    .object({
      currentPassword: z.string().min(1).max(200),
      newPassword: z.string().min(12, "Use at least 12 characters").max(200),
    })
    .strict(),
};

export const twoFactorCodeSchema = { body: z.object({ code }).strict() };

export class AdminAuthController {
  constructor(
    private readonly service: AdminAuthService,
    private readonly twoFactor: TwoFactorService,
    private readonly signIns: SignInService,
    /** How long the password step stays good for the second step. */
    private readonly challengeMaxAgeMs: number,
  ) {}

  /** Signed in: the session cookie replaces the (now spent) login challenge. */
  private startSession(res: Response, session: AdminSession): void {
    res.cookie(ADMIN_SESSION_COOKIE, session.token, adminCookieOptions(session.cookieMaxAgeMs));
    res.clearCookie(ADMIN_CHALLENGE_COOKIE, adminCookieOptions());
    setNoStore(res);
  }

  login = async (req: Request, res: Response): Promise<void> => {
    const { body } = validated(req, adminLoginSchema);
    const result = await this.service.login(
      body.email,
      body.password,
      body.remember,
      requestContext(req),
    );
    if (result.kind === "challenge") {
      res.cookie(
        ADMIN_CHALLENGE_COOKIE,
        result.challengeToken,
        adminCookieOptions(this.challengeMaxAgeMs),
      );
      setNoStore(res);
      sendSuccess(res, { admin: null, twoFactor: result.step });
      return;
    }
    this.startSession(res, result);
    sendSuccess(res, { admin: result.admin, twoFactor: null });
  };

  /** POST /2fa/setup: a new authenticator secret to scan (password step done, no app yet). */
  twoFactorSetup = async (req: Request, res: Response): Promise<void> => {
    const setup = await this.twoFactor.beginSetup(readCookie(req, ADMIN_CHALLENGE_COOKIE));
    setNoStore(res);
    sendSuccess(res, setup);
  };

  /** POST /2fa/enable: confirms the scan with a code; signs in and shows the backup codes. */
  twoFactorEnable = async (req: Request, res: Response): Promise<void> => {
    const { body } = validated(req, twoFactorCodeSchema);
    const { session, backupCodes } = await this.twoFactor.enable(
      readCookie(req, ADMIN_CHALLENGE_COOKIE),
      body.code,
      requestContext(req),
    );
    this.startSession(res, session);
    sendSuccess(res, { admin: session.admin, backupCodes });
  };

  /** POST /2fa/verify: the second sign-in step. */
  twoFactorVerify = async (req: Request, res: Response): Promise<void> => {
    const { body } = validated(req, twoFactorCodeSchema);
    const session = await this.twoFactor.verify(
      readCookie(req, ADMIN_CHALLENGE_COOKIE),
      body.code,
      requestContext(req),
    );
    this.startSession(res, session);
    sendSuccess(res, { admin: session.admin });
  };

  /** GET /2fa: this account's authenticator status. */
  twoFactorStatus = async (req: Request, res: Response): Promise<void> => {
    setNoStore(res);
    sendSuccess(res, await this.twoFactor.status(currentAdmin(req).id));
  };

  /** POST /2fa/backup-codes: a fresh set of backup codes, against a current code. */
  twoFactorBackupCodes = async (req: Request, res: Response): Promise<void> => {
    const { body } = validated(req, twoFactorCodeSchema);
    const backupCodes = await this.twoFactor.regenerateBackupCodes(
      currentAdmin(req),
      body.code,
      requestContext(req),
    );
    setNoStore(res);
    sendSuccess(res, { backupCodes });
  };

  logout = async (req: Request, res: Response): Promise<void> => {
    await this.service.logout(readCookie(req, ADMIN_SESSION_COOKIE), requestContext(req));
    res.clearCookie(ADMIN_SESSION_COOKIE, adminCookieOptions());
    res.clearCookie(ADMIN_CHALLENGE_COOKIE, adminCookieOptions());
    setNoStore(res);
    sendSuccess(res, { admin: null });
  };

  /** POST /logout-all: signs this account out on every device. */
  logoutAll = async (req: Request, res: Response): Promise<void> => {
    await this.service.signOutEverywhere(currentAdmin(req), requestContext(req));
    res.clearCookie(ADMIN_SESSION_COOKIE, adminCookieOptions());
    setNoStore(res);
    sendSuccess(res, { admin: null });
  };

  /** POST /password: changes your own password; other devices are signed out. */
  changePassword = async (req: Request, res: Response): Promise<void> => {
    const { body } = validated(req, changePasswordSchema);
    const session = await this.service.changePassword(
      currentAdmin(req),
      body.currentPassword,
      body.newPassword,
      requestContext(req),
    );
    this.startSession(res, session);
    sendSuccess(res, { admin: session.admin });
  };

  /** GET /sign-ins: the networks this account has signed in from. */
  signInPlaces = async (req: Request, res: Response): Promise<void> => {
    setNoStore(res);
    sendSuccess(res, await this.signIns.list(currentAdmin(req).id, req.ip ?? ""));
  };

  me = (req: Request, res: Response): void => {
    setNoStore(res);
    sendSuccess(res, { admin: currentAdmin(req) });
  };
}
