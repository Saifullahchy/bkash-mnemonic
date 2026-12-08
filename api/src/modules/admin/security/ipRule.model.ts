import { Schema, model, type Types } from "mongoose";

export const IP_RULE_KINDS = ["allow", "block"] as const;
export type IpRuleKind = (typeof IP_RULE_KINDS)[number];

/** An address or range the admin panel always refuses ("block") or accepts ("allow"). */
export interface AdminIpRule {
  kind: IpRuleKind;
  /** Canonical range text (core/utils/network.ts parseIpRange). */
  range: string;
  note: string;
  createdById: Types.ObjectId | null;
  createdByName: string;
  createdAt: Date;
}

const ipRuleSchema = new Schema<AdminIpRule>(
  {
    kind: { type: String, enum: IP_RULE_KINDS, required: true },
    range: { type: String, required: true, maxlength: 64 },
    note: { type: String, default: "", trim: true, maxlength: 120 },
    createdById: { type: Schema.Types.ObjectId, ref: "Admin", default: null },
    createdByName: { type: String, default: "", maxlength: 80 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
ipRuleSchema.index({ kind: 1, range: 1 }, { unique: true });

export type AdminIpRuleRecord = AdminIpRule & { _id: Types.ObjectId };
export const AdminIpRuleModel = model<AdminIpRule>("AdminIpRule", ipRuleSchema);

/** Panel-wide security switches; a single document. */
export interface AdminSecuritySettings {
  key: "security";
  /** On = only addresses on the allowed list reach the admin panel at all. */
  allowlistEnabled: boolean;
}

const settingsSchema = new Schema<AdminSecuritySettings>({
  key: { type: String, required: true, unique: true },
  allowlistEnabled: { type: Boolean, default: false },
});
export const AdminSecuritySettingsModel = model<AdminSecuritySettings>(
  "AdminSecuritySettings",
  settingsSchema,
);
