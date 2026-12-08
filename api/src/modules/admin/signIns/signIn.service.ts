import { isValidObjectId, Types } from "mongoose";
import { logger } from "../../../config/logger.js";
import { networkKey, normalizeIp } from "../../../core/utils/network.js";
import type { RequestContext } from "../audit/auditLog.service.js";
import { AdminSignInModel, type AdminSignInRecord } from "./signIn.model.js";

export interface SignInPlaceDto {
  ip: string;
  userAgent: string;
  firstSeenAt: string;
  lastSeenAt: string;
  /** Sign-ins from this network. */
  count: number;
  /** The network this request came from. */
  current: boolean;
}

export type SignInKind =
  /** Signed in from here before. */
  | "known"
  /** The account's very first sign-in: nothing to compare with. */
  | "first"
  /** A network this account has never signed in from. */
  | "new";

const MAX_PLACES = 100;

/** Where each admin has signed in from, and whether a sign-in comes from somewhere new. */
export class SignInService {
  /**
   * Notes a successful sign-in. Never throws: history is not worth failing a sign-in
   * for, so a problem is reported to the server log and treated as a known place.
   */
  async record(adminId: string, context: RequestContext, now: Date): Promise<SignInKind> {
    const network = networkKey(context.ip);
    if (!network || !isValidObjectId(adminId)) return "known";
    try {
      const id = new Types.ObjectId(adminId);
      const before = await AdminSignInModel.findOneAndUpdate(
        { adminId: id, network },
        {
          $set: { ip: normalizeIp(context.ip), userAgent: context.userAgent, lastSeenAt: now },
          $setOnInsert: { firstSeenAt: now },
          $inc: { count: 1 },
        },
        { upsert: true, returnDocument: "before" },
      )
        .lean()
        .exec();
      if (before) return "known";
      const places = await AdminSignInModel.countDocuments({ adminId: id }).limit(2).exec();
      return places > 1 ? "new" : "first";
    } catch (error) {
      logger.error({ err: error }, "Could not record admin sign-in place");
      return "known";
    }
  }

  /** Most recent first. `currentIp` marks the network the caller is on now. */
  async list(adminId: string, currentIp: string): Promise<SignInPlaceDto[]> {
    if (!isValidObjectId(adminId)) return [];
    const current = networkKey(currentIp);
    const places = await AdminSignInModel.find({ adminId: new Types.ObjectId(adminId) })
      .sort({ lastSeenAt: -1 })
      .limit(MAX_PLACES)
      .lean<AdminSignInRecord[]>()
      .exec();
    return places.map((place) => ({
      ip: place.ip,
      userAgent: place.userAgent,
      firstSeenAt: place.firstSeenAt.toISOString(),
      lastSeenAt: place.lastSeenAt.toISOString(),
      count: place.count,
      current: current !== "" && place.network === current,
    }));
  }
}
