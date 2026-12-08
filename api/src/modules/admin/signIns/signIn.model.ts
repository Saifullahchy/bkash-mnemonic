import { Schema, model, type Types } from "mongoose";

/**
 * One row per network an admin has signed in from: the account's "known places".
 * A sign-in from a network with no row yet is a new place.
 */
export interface AdminSignIn {
  adminId: Types.ObjectId;
  /** networkKey(): the IPv4 address, or the IPv6 /64. */
  network: string;
  /** The exact address last seen on this network. */
  ip: string;
  userAgent: string;
  firstSeenAt: Date;
  lastSeenAt: Date;
  count: number;
}

const signInSchema = new Schema<AdminSignIn>({
  adminId: { type: Schema.Types.ObjectId, ref: "Admin", required: true },
  network: { type: String, required: true, maxlength: 64 },
  ip: { type: String, required: true, maxlength: 64 },
  userAgent: { type: String, default: "", maxlength: 300 },
  firstSeenAt: { type: Date, required: true },
  lastSeenAt: { type: Date, required: true },
  count: { type: Number, default: 1 },
});

signInSchema.index({ adminId: 1, network: 1 }, { unique: true });
signInSchema.index({ adminId: 1, lastSeenAt: -1 });

export type AdminSignInRecord = AdminSignIn & { _id: Types.ObjectId };

export const AdminSignInModel = model<AdminSignIn>("AdminSignIn", signInSchema);
