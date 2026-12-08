import { randomInt } from "node:crypto";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "../../../core/errors/AppError.js";
import { hashPassword } from "../../../core/security/passwords.js";
import type { Clock } from "../../../core/utils/clock.js";
import type { AdminRecord, AdminRole } from "../admin.model.js";
import type { AdminRepository } from "../admin.repository.js";
import type { AdminDto } from "../auth/adminAuth.service.js";

export interface TeamMemberDto {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  isActive: boolean;
  twoFactorEnabled: boolean;
  /** Still on a temporary password. */
  mustChangePassword: boolean;
  /** Locked out by too many failed sign-ins, until this time. */
  lockedUntil: string | null;
  lastLoginAt: string | null;
  createdAt: string;
}

/** No 0/O, 1/I/l: the password is read off a screen and typed once. */
const PASSWORD_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";

/** 16 random characters in four groups, e.g. "hT4k-Zq7m-W2ep-9RcA" (~92 bits). */
export function temporaryPassword(): string {
  const groups = Array.from({ length: 4 }, () =>
    Array.from({ length: 4 }, () => PASSWORD_ALPHABET[randomInt(PASSWORD_ALPHABET.length)]).join(
      "",
    ),
  );
  return groups.join("-");
}

/**
 * The team page: who can sign in to the panel, and as what. Super admins only (enforced
 * on the router). Nobody changes their own role or access here, so the super admin
 * making a change always remains: the team can never be left without one.
 */
export class TeamService {
  constructor(
    private readonly admins: AdminRepository,
    private readonly clock: Clock,
  ) {}

  async list(): Promise<TeamMemberDto[]> {
    return (await this.admins.list()).map((admin) => this.toDto(admin));
  }

  /** Adds a member with a temporary password, returned once for the super admin to pass on. */
  async create(input: {
    name: string;
    email: string;
    role: AdminRole;
  }): Promise<{ member: TeamMemberDto; temporaryPassword: string }> {
    if (await this.admins.emailTaken(input.email)) {
      throw new ConflictError("Someone on the team already uses this email");
    }
    const password = temporaryPassword();
    const admin = await this.admins.create({
      ...input,
      passwordHash: await hashPassword(password),
      mustChangePassword: true,
    });
    return { member: this.toDto(admin), temporaryPassword: password };
  }

  async update(
    me: AdminDto,
    id: string,
    changes: { name?: string; role?: AdminRole; isActive?: boolean },
  ): Promise<TeamMemberDto> {
    if (Object.keys(changes).length === 0) throw new BadRequestError("Nothing to change");
    const existing = await this.admins.findById(id);
    if (!existing) throw new NotFoundError("Team member");
    const roleChanges = changes.role !== undefined && changes.role !== existing.role;
    const accessChanges = changes.isActive !== undefined && changes.isActive !== existing.isActive;
    if ((roleChanges || accessChanges) && id === me.id) {
      throw new ForbiddenError("You cannot change your own role or access");
    }
    // A new role or a switched-off account takes effect now, not at the next sign-in.
    const updated = await this.admins.updateMember(id, changes, roleChanges || accessChanges);
    if (!updated) throw new NotFoundError("Team member");
    return this.toDto(updated);
  }

  /** New temporary password; the member is signed out and must pick their own next. */
  async resetPassword(
    me: AdminDto,
    id: string,
  ): Promise<{ member: TeamMemberDto; temporaryPassword: string }> {
    this.notSelf(me, id, "Change your own password from your account menu");
    const password = temporaryPassword();
    if (!(await this.admins.setPassword(id, await hashPassword(password), true))) {
      throw new NotFoundError("Team member");
    }
    return { member: await this.member(id), temporaryPassword: password };
  }

  /** Lost phone: removes the authenticator; the member sets a new one up at next sign-in. */
  async resetTwoFactor(me: AdminDto, id: string): Promise<TeamMemberDto> {
    this.notSelf(me, id, "Ask another super admin to reset your authenticator");
    if (!(await this.admins.resetTwoFactor(id))) throw new NotFoundError("Team member");
    return this.member(id);
  }

  /** Ends every session of the member, on every device. */
  async signOut(id: string): Promise<TeamMemberDto> {
    if (!(await this.admins.bumpSessionVersion(id))) throw new NotFoundError("Team member");
    return this.member(id);
  }

  private notSelf(me: AdminDto, id: string, message: string): void {
    if (id === me.id) throw new ForbiddenError(message);
  }

  private async member(id: string): Promise<TeamMemberDto> {
    const admin = await this.admins.findById(id);
    if (!admin) throw new NotFoundError("Team member");
    return this.toDto(admin);
  }

  private toDto(admin: AdminRecord): TeamMemberDto {
    const locked = admin.lockedUntil && admin.lockedUntil > this.clock.now();
    return {
      id: admin._id.toString(),
      name: admin.name,
      email: admin.email,
      role: admin.role,
      isActive: admin.isActive,
      twoFactorEnabled: Boolean(admin.totpEnabledAt),
      mustChangePassword: Boolean(admin.mustChangePassword),
      lockedUntil: locked ? admin.lockedUntil!.toISOString() : null,
      lastLoginAt: admin.lastLoginAt?.toISOString() ?? null,
      createdAt: admin.createdAt.toISOString(),
    };
  }
}
