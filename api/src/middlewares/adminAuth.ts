import type { Request, RequestHandler } from "express";
import { AppError, ForbiddenError, UnauthorizedError } from "../core/errors/AppError.js";
import {
  ADMIN_CHALLENGE_COOKIE,
  ADMIN_SESSION_COOKIE,
  adminCookieOptions,
  readCookie,
} from "../core/http/cookies.js";
import { networkKey } from "../core/utils/network.js";
import { requestContext } from "../modules/admin/audit/auditLog.service.js";
import type { SessionTokens } from "../core/security/sessionTokens.js";
import { hasRole, type AdminRole } from "../modules/admin/admin.model.js";
import {
  toAdminDto,
  type AdminAuthService,
  type AdminDto,
} from "../modules/admin/auth/adminAuth.service.js";

declare module "express-serve-static-core" {
  interface Request {
    /** Set by requireAdmin for authenticated, active admins. */
    admin?: AdminDto;
  }
}

export interface AdminAuthMiddleware {
  requireAdmin: RequestHandler;
  /** Lets the request through when the admin holds `role` or a role above it. */
  requireRole: (role: AdminRole) => RequestHandler;
  /** Stops an admin on a temporary password from using the panel until they change it. */
  requireOwnPassword: RequestHandler;
}

/**
 * `twoFactor: "code"` = a login challenge was issued: an authenticator code is enough
 * to carry on. null = sign in again from the start.
 */
export class NetworkChangedError extends AppError {
  constructor(twoFactor: "code" | null) {
    super(
      "Your network changed since you signed in. Please confirm it is you.",
      401,
      "NETWORK_CHANGED",
      { twoFactor },
    );
  }
}

export class PasswordChangeRequiredError extends AppError {
  constructor() {
    super("Set your own password before using the panel.", 403, "PASSWORD_CHANGE_REQUIRED");
  }
}

/**
 * Admin routes: a valid admin JWT (separate secret + audience from participants)
 * AND an account that still exists, is active and has not been signed out
 * everywhere since the token was issued — checked against the DB on every
 * request so deactivating an admin takes effect immediately.
 */
export function createAdminAuthMiddleware(
  tokens: SessionTokens,
  service: AdminAuthService,
  options: {
    /** Refuse a session used from another network than the one it was started on. */
    ipRecheck: boolean;
    challengeMaxAgeMs: number;
  },
): AdminAuthMiddleware {
  return {
    requireAdmin: async (req, res, next) => {
      const claims = await tokens.verifySubject(readCookie(req, ADMIN_SESSION_COOKIE));
      const admin = claims ? await service.getActiveAdmin(claims.subjectId, claims.version) : null;
      if (!claims || !admin) throw new UnauthorizedError("Please sign in to the admin panel");

      // Sessions from before networks were recorded carry none and are let through.
      const here = networkKey(req.ip ?? "");
      if (options.ipRecheck && claims.network && here && claims.network !== here) {
        const challenge = await service.networkChanged(admin, claims, requestContext(req));
        if (challenge) {
          res.cookie(
            ADMIN_CHALLENGE_COOKIE,
            challenge,
            adminCookieOptions(options.challengeMaxAgeMs),
          );
        }
        throw new NetworkChangedError(challenge ? "code" : null);
      }
      req.admin = toAdminDto(admin);
      next();
    },
    requireOwnPassword: (req, _res, next) => {
      if (req.admin?.mustChangePassword) throw new PasswordChangeRequiredError();
      next();
    },
    requireRole: (role) => (req, _res, next) => {
      if (!req.admin || !hasRole(req.admin.role, role)) {
        throw new ForbiddenError("Your role does not allow this action");
      }
      next();
    },
  };
}

export function currentAdmin(req: Request): AdminDto {
  if (!req.admin) throw new UnauthorizedError();
  return req.admin;
}
