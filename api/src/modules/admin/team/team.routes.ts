import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { sendSuccess } from "../../../core/http/apiResponse.js";
import { setNoStore } from "../../../core/http/cache.js";
import { currentAdmin, type AdminAuthMiddleware } from "../../../middlewares/adminAuth.js";
import { validate, validated } from "../../../middlewares/validate.js";
import { ADMIN_ROLES } from "../admin.model.js";
import type { SignInService } from "../signIns/signIn.service.js";
import type { TeamService } from "./team.service.js";

const name = z.string().trim().min(1, "Enter a name").max(80);
const params = z.object({ id: z.string().regex(/^[a-f0-9]{24}$/i, "Unknown team member") });

/** Chosen by the super admin; same rule as a password an admin sets for themselves. */
const password = z.string().min(12, "Use at least 12 characters").max(200);
/** Make the member choose their own password at first sign-in. */
const requireChange = z.boolean().default(false);

const createMemberSchema = {
  body: z
    .object({
      name,
      email: z.email("Enter a valid email address").max(120).trim().toLowerCase(),
      role: z.enum(ADMIN_ROLES),
      password,
      requireChange,
    })
    .strict(),
};
const resetPasswordSchema = {
  params,
  body: z.object({ password, requireChange }).strict(),
};
const updateMemberSchema = {
  params,
  body: z
    .object({
      name: name.optional(),
      role: z.enum(ADMIN_ROLES).optional(),
      isActive: z.boolean().optional(),
    })
    .strict(),
};
const memberSchema = { params };

export class TeamController {
  constructor(
    private readonly service: TeamService,
    private readonly signIns: SignInService,
  ) {}

  /** GET /:id/sign-ins: the networks a member has signed in from. */
  signInPlaces = async (req: Request, res: Response): Promise<void> => {
    const { params: p } = validated(req, memberSchema);
    setNoStore(res);
    sendSuccess(res, await this.signIns.list(p.id, ""));
  };

  list = async (_req: Request, res: Response): Promise<void> => {
    setNoStore(res);
    sendSuccess(res, await this.service.list());
  };

  create = async (req: Request, res: Response): Promise<void> => {
    const { body } = validated(req, createMemberSchema);
    sendSuccess(res, await this.service.create(body), { status: 201 });
  };

  update = async (req: Request, res: Response): Promise<void> => {
    const { params: p, body } = validated(req, updateMemberSchema);
    const changes = Object.fromEntries(
      Object.entries(body).filter(([, value]) => value !== undefined),
    );
    sendSuccess(res, await this.service.update(currentAdmin(req), p.id, changes));
  };

  resetPassword = async (req: Request, res: Response): Promise<void> => {
    const { params: p, body } = validated(req, resetPasswordSchema);
    sendSuccess(
      res,
      await this.service.resetPassword(currentAdmin(req), p.id, body.password, body.requireChange),
    );
  };

  resetTwoFactor = async (req: Request, res: Response): Promise<void> => {
    const { params: p } = validated(req, memberSchema);
    sendSuccess(res, await this.service.resetTwoFactor(currentAdmin(req), p.id));
  };

  signOut = async (req: Request, res: Response): Promise<void> => {
    const { params: p } = validated(req, memberSchema);
    sendSuccess(res, await this.service.signOut(p.id));
  };
}

/**
 * Mounted at /v1/admin/team behind requireAdmin. Super admins only, reads included:
 * the list shows who has access to the panel. Members are switched off, never deleted,
 * so the audit log always has a name for its entries.
 */
export function createTeamRouter(controller: TeamController, auth: AdminAuthMiddleware): Router {
  const router = Router();
  router.use(auth.requireRole("super_admin"));
  router.get("/", controller.list);
  router.post("/", validate(createMemberSchema), controller.create);
  router.patch("/:id", validate(updateMemberSchema), controller.update);
  router.get("/:id/sign-ins", validate(memberSchema), controller.signInPlaces);
  router.post("/:id/reset-password", validate(resetPasswordSchema), controller.resetPassword);
  router.post("/:id/reset-2fa", validate(memberSchema), controller.resetTwoFactor);
  router.post("/:id/sign-out", validate(memberSchema), controller.signOut);
  return router;
}
