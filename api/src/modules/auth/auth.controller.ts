import type { Request, Response } from "express";
import { sendSuccess } from "../../core/http/apiResponse.js";
import { setNoStore } from "../../core/http/cache.js";
import {
  clearSessionCookieOptions,
  SESSION_COOKIE,
  sessionCookieOptions,
} from "../../core/http/cookies.js";
import type { SessionTokens } from "../../core/security/sessionTokens.js";
import { validated } from "../../middlewares/validate.js";
import { visitorOf } from "../../middlewares/visitor.js";
import { localeOf } from "../../core/i18n/locale.js";
import { phoneLoginSchema, verifyOtpSchema } from "./auth.schema.js";
import type { AuthService, LoginResult } from "./auth.service.js";

export class AuthController {
  constructor(
    private readonly service: AuthService,
    private readonly tokens: SessionTokens,
  ) {}

  /**
   * Logs the number in, or (OTP on) sends it a code: then `participant` is null and
   * `otp` tells the form how long the code lasts and when it can be sent again.
   * `?lang=bn` sends the Bangla SMS.
   */
  loginWithPhone = async (req: Request, res: Response): Promise<void> => {
    const { body } = validated(req, phoneLoginSchema);
    const visitor = visitorOf(req);
    const result = await this.service.loginWithPhone(
      body.phone,
      { visitorId: visitor.id, deviceHash: visitor.deviceHash },
      localeOf(req),
    );
    setNoStore(res);
    if ("otp" in result) sendSuccess(res, { participant: null, otp: result.otp });
    else this.sendSession(res, result);
  };

  verifyOtp = async (req: Request, res: Response): Promise<void> => {
    const { body } = validated(req, verifyOtpSchema);
    const visitor = visitorOf(req);
    const result = await this.service.verifyOtp(body.phone, body.code, {
      visitorId: visitor.id,
      deviceHash: visitor.deviceHash,
    });
    setNoStore(res);
    this.sendSession(res, result);
  };

  private sendSession(res: Response, { participant, sessionToken }: LoginResult): void {
    res.cookie(SESSION_COOKIE, sessionToken, sessionCookieOptions(this.tokens.maxAgeMs));
    sendSuccess(res, { participant });
  }

  logout = (_req: Request, res: Response): void => {
    res.clearCookie(SESSION_COOKIE, clearSessionCookieOptions());
    setNoStore(res);
    sendSuccess(res, { participant: null });
  };

  /** Who is logged in? Guests get `participant: null` (200, not 401) to keep consoles clean. */
  session = async (req: Request, res: Response): Promise<void> => {
    setNoStore(res);
    if (!req.participant) {
      sendSuccess(res, { participant: null });
      return;
    }
    const participant = await this.service.getSessionParticipant(req.participant.participantId);
    if (!participant) this.logout(req, res);
    else sendSuccess(res, { participant });
  };
}
