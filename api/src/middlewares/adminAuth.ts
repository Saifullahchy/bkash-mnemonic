import type { Request, RequestHandler } from "express";
import { ForbiddenError, UnauthorizedError } from "../core/errors/AppError.js";
import { ADMIN_SESSION_COOKIE, readCookie } from "../core/http/cookies.js";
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
): AdminAuthMiddleware {
  return {
    requireAdmin: async (req, _res, next) => {
      const claims = await tokens.verifySubject(readCookie(req, ADMIN_SESSION_COOKIE));
      const admin = claims ? await service.getActiveAdmin(claims.subjectId, claims.version) : null;
      if (!admin) throw new UnauthorizedError("Please sign in to the admin panel");
      req.admin = toAdminDto(admin);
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
