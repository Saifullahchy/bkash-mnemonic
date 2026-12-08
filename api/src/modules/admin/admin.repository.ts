import type { Types } from "mongoose";
import { isValidObjectId } from "mongoose";
import { AdminModel, type AdminRecord, type AdminRole } from "./admin.model.js";

export type AdminWithPassword = AdminRecord & { passwordHash: string };

const TWO_FACTOR_FIELDS = "+totpSecret +totpPendingSecret +backupCodes";

export class AdminRepository {
  findByEmailWithPassword(email: string): Promise<AdminWithPassword | null> {
    return AdminModel.findOne({ email: email.toLowerCase() })
      .select("+passwordHash")
      .lean<AdminWithPassword>()
      .exec();
  }

  findById(id: string): Promise<AdminRecord | null> {
    if (!isValidObjectId(id)) return Promise.resolve(null);
    return AdminModel.findById(id).lean<AdminRecord>().exec();
  }

  list(): Promise<AdminRecord[]> {
    return AdminModel.find().sort({ createdAt: 1 }).lean<AdminRecord[]>().exec();
  }

  async emailTaken(email: string): Promise<boolean> {
    return (await AdminModel.exists({ email: email.toLowerCase() }).exec()) !== null;
  }

  /** Changes profile fields; `signOut` also ends every session of the account. */
  updateMember(
    id: string,
    changes: { name?: string; role?: AdminRole; isActive?: boolean },
    signOut: boolean,
  ): Promise<AdminRecord | null> {
    if (!isValidObjectId(id)) return Promise.resolve(null);
    return AdminModel.findByIdAndUpdate(
      id,
      { $set: changes, ...(signOut ? { $inc: { sessionVersion: 1 } } : {}) },
      { returnDocument: "after", runValidators: true },
    )
      .lean<AdminRecord>()
      .exec();
  }

  /**
   * Sets a new password, clears any lockout and ends every session. `mustChange` marks
   * a password someone else has seen (a temporary one).
   */
  async setPassword(id: string, passwordHash: string, mustChange: boolean): Promise<boolean> {
    if (!isValidObjectId(id)) return false;
    const result = await AdminModel.updateOne(
      { _id: id },
      {
        $set: {
          passwordHash,
          mustChangePassword: mustChange,
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
        $inc: { sessionVersion: 1 },
      },
    ).exec();
    return result.matchedCount === 1;
  }

  findByIdWithPassword(id: string): Promise<AdminWithPassword | null> {
    if (!isValidObjectId(id)) return Promise.resolve(null);
    return AdminModel.findById(id).select("+passwordHash").lean<AdminWithPassword>().exec();
  }

  async create(input: {
    name: string;
    email: string;
    passwordHash: string;
    role: AdminRole;
    mustChangePassword?: boolean;
  }) {
    const doc = await AdminModel.create(input);
    return doc.toObject<AdminRecord>();
  }

  /**
   * Atomically counts a failed login and locks the account once the threshold
   * is reached — one pipeline update, so parallel guesses can't skip the lock.
   */
  async recordFailedLogin(id: Types.ObjectId, now: Date, maxAttempts: number, lockMs: number) {
    await AdminModel.collection.updateOne({ _id: id }, [
      { $set: { failedLoginAttempts: { $add: [{ $ifNull: ["$failedLoginAttempts", 0] }, 1] } } },
      {
        $set: {
          lockedUntil: {
            $cond: [
              { $gte: ["$failedLoginAttempts", maxAttempts] },
              new Date(now.getTime() + lockMs),
              "$lockedUntil",
            ],
          },
          // After a lock, the next window starts from zero.
          failedLoginAttempts: {
            $cond: [{ $gte: ["$failedLoginAttempts", maxAttempts] }, 0, "$failedLoginAttempts"],
          },
        },
      },
    ]);
  }

  /** Includes the encrypted authenticator secrets and backup-code fingerprints. */
  findByIdWithTwoFactor(id: string): Promise<AdminRecord | null> {
    if (!isValidObjectId(id)) return Promise.resolve(null);
    return AdminModel.findById(id).select(TWO_FACTOR_FIELDS).lean<AdminRecord>().exec();
  }

  async setPendingTotpSecret(id: string, encryptedSecret: string): Promise<void> {
    await AdminModel.updateOne(
      { _id: id },
      { $set: { totpPendingSecret: encryptedSecret } },
    ).exec();
  }

  /**
   * Turns the second step on with the secret that was just confirmed. Conditional on
   * the pending secret being the one that was checked, so two setups racing each other
   * cannot leave the account with a secret the admin never scanned.
   */
  async enableTotp(input: {
    id: string;
    encryptedSecret: string;
    step: number;
    backupCodeHashes: string[];
    now: Date;
  }): Promise<boolean> {
    const result = await AdminModel.updateOne(
      { _id: input.id, totpPendingSecret: input.encryptedSecret, totpEnabledAt: null },
      {
        $set: {
          totpSecret: input.encryptedSecret,
          totpPendingSecret: null,
          totpEnabledAt: input.now,
          totpLastStep: input.step,
          backupCodes: input.backupCodeHashes.map((hash) => ({ hash, usedAt: null })),
        },
      },
    ).exec();
    return result.modifiedCount === 1;
  }

  /** Marks a step as used; false when it (or a later one) was already used: a replay. */
  async consumeTotpStep(id: string, step: number): Promise<boolean> {
    const result = await AdminModel.updateOne(
      { _id: id, totpLastStep: { $lt: step } },
      { $set: { totpLastStep: step } },
    ).exec();
    return result.modifiedCount === 1;
  }

  /** Spends a backup code; false when it does not exist or was already used. */
  async consumeBackupCode(id: string, hash: string, now: Date): Promise<boolean> {
    const result = await AdminModel.updateOne(
      { _id: id, backupCodes: { $elemMatch: { hash, usedAt: null } } },
      { $set: { "backupCodes.$.usedAt": now } },
    ).exec();
    return result.modifiedCount === 1;
  }

  async replaceBackupCodes(id: string, hashes: string[]): Promise<void> {
    await AdminModel.updateOne(
      { _id: id },
      { $set: { backupCodes: hashes.map((hash) => ({ hash, usedAt: null })) } },
    ).exec();
  }

  /**
   * Removes the authenticator from an account (lost phone) and signs it out everywhere.
   * With ADMIN_2FA_REQUIRED on, the next sign-in walks through setup again.
   */
  async resetTwoFactor(id: string): Promise<boolean> {
    if (!isValidObjectId(id)) return false;
    const result = await AdminModel.updateOne(
      { _id: id },
      {
        $set: {
          totpEnabledAt: null,
          totpSecret: null,
          totpPendingSecret: null,
          totpLastStep: 0,
          backupCodes: [],
        },
        $inc: { sessionVersion: 1 },
      },
    ).exec();
    return result.matchedCount === 1;
  }

  /** Signs the account out everywhere; returns false when it does not exist. */
  async bumpSessionVersion(id: string): Promise<boolean> {
    if (!isValidObjectId(id)) return false;
    const result = await AdminModel.updateOne({ _id: id }, { $inc: { sessionVersion: 1 } }).exec();
    return result.matchedCount === 1;
  }

  async recordSuccessfulLogin(id: Types.ObjectId, now: Date): Promise<void> {
    await AdminModel.updateOne(
      { _id: id },
      { $set: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: now } },
    ).exec();
  }
}
