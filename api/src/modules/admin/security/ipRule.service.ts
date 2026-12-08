import { isValidObjectId } from "mongoose";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "../../../core/errors/AppError.js";
import {
  normalizeIp,
  parseIpRange,
  rangeContains,
  type IpRange,
} from "../../../core/utils/network.js";
import type { AdminDto } from "../auth/adminAuth.service.js";
import {
  AdminIpRuleModel,
  AdminSecuritySettingsModel,
  type AdminIpRuleRecord,
  type IpRuleKind,
} from "./ipRule.model.js";

export interface IpRuleDto {
  id: string;
  kind: IpRuleKind;
  range: string;
  note: string;
  createdByName: string;
  createdAt: string;
}

export interface IpRulesOverview {
  /** On = only the allowed list reaches the panel. */
  allowlistEnabled: boolean;
  rules: IpRuleDto[];
  /** The address this request came from. */
  yourIp: string;
  /** Whether that address is on the allowed list (needed before switching it on). */
  yourIpAllowed: boolean;
}

export type IpVerdict = "ok" | "blocked" | "not_allowed";

interface Snapshot {
  allowlistEnabled: boolean;
  allow: IpRange[];
  block: IpRange[];
  loadedAt: number;
}

/** Rules are read on every admin request; other API instances pick changes up this fast. */
const CACHE_MS = 5_000;
const MAX_RULES = 200;

const toDto = (rule: AdminIpRuleRecord): IpRuleDto => ({
  id: rule._id.toString(),
  kind: rule.kind,
  range: rule.range,
  note: rule.note,
  createdByName: rule.createdByName,
  createdAt: rule.createdAt.toISOString(),
});

const covers = (ranges: IpRange[], ip: string) => ranges.some((range) => rangeContains(range, ip));

/**
 * Which addresses may reach the admin panel. Blocked addresses are always refused; when
 * the allowed list is on, everything not on it is refused too. Every change is checked
 * against the address making it, so a super admin cannot lock themselves out.
 * (If it happens anyway, e.g. the office IP changes: `npm run admin:ip-reset`.)
 */
export class IpRuleService {
  private snapshot: Snapshot | null = null;

  async check(ip: string): Promise<IpVerdict> {
    const rules = await this.rules();
    if (covers(rules.block, ip)) return "blocked";
    if (rules.allowlistEnabled && !covers(rules.allow, ip)) return "not_allowed";
    return "ok";
  }

  async overview(ip: string): Promise<IpRulesOverview> {
    const [rules, settings] = await Promise.all([
      AdminIpRuleModel.find().sort({ kind: 1, createdAt: 1 }).lean<AdminIpRuleRecord[]>().exec(),
      AdminSecuritySettingsModel.findOne({ key: "security" }).lean().exec(),
    ]);
    const allow = rules
      .filter((r) => r.kind === "allow")
      .flatMap((r) => parseIpRange(r.range) ?? []);
    return {
      allowlistEnabled: settings?.allowlistEnabled ?? false,
      rules: rules.map(toDto),
      yourIp: normalizeIp(ip),
      yourIpAllowed: covers(allow, ip),
    };
  }

  async addRule(
    me: AdminDto,
    ip: string,
    input: { kind: IpRuleKind; range: string; note: string },
  ): Promise<IpRuleDto> {
    const range = parseIpRange(input.range);
    if (!range) {
      throw new BadRequestError("Enter an IP address (203.0.113.7) or a range (203.0.113.0/24)");
    }
    if (input.kind === "block" && rangeContains(range, ip)) {
      throw new ForbiddenError("This would block the address you are using right now");
    }
    if ((await AdminIpRuleModel.countDocuments().exec()) >= MAX_RULES) {
      throw new ConflictError(`There can be at most ${MAX_RULES} rules. Remove one first.`);
    }
    if (await AdminIpRuleModel.exists({ kind: input.kind, range: range.text }).exec()) {
      throw new ConflictError("This address is already on the list");
    }
    const rule = await AdminIpRuleModel.create({
      kind: input.kind,
      range: range.text,
      note: input.note,
      createdById: me.id,
      createdByName: me.name,
    });
    this.snapshot = null;
    return toDto(rule.toObject<AdminIpRuleRecord>());
  }

  async removeRule(ip: string, id: string): Promise<void> {
    const rule = isValidObjectId(id)
      ? await AdminIpRuleModel.findById(id).lean<AdminIpRuleRecord>().exec()
      : null;
    if (!rule) throw new NotFoundError("Rule");

    if (rule.kind === "allow") {
      const rules = await this.rules(true);
      const remaining = rules.allow.filter((range) => range.text !== rule.range);
      if (rules.allowlistEnabled && !covers(remaining, ip)) {
        throw new ConflictError(
          "Removing this would lock you out: it is the rule that allows your address. Switch the allowed list off first, or add another rule that covers you.",
        );
      }
    }
    await AdminIpRuleModel.deleteOne({ _id: rule._id }).exec();
    this.snapshot = null;
  }

  async setAllowlist(ip: string, enabled: boolean): Promise<void> {
    if (enabled) {
      const rules = await this.rules(true);
      if (!covers(rules.allow, ip)) {
        throw new ConflictError(
          "Add the address you are using now to the allowed list first, or you would lock yourself out.",
        );
      }
    }
    await AdminSecuritySettingsModel.updateOne(
      { key: "security" },
      { $set: { allowlistEnabled: enabled } },
      { upsert: true },
    ).exec();
    this.snapshot = null;
  }

  private async rules(fresh = false): Promise<Snapshot> {
    const cached = this.snapshot;
    if (!fresh && cached && Date.now() - cached.loadedAt < CACHE_MS) return cached;
    const [rules, settings] = await Promise.all([
      AdminIpRuleModel.find().lean<AdminIpRuleRecord[]>().exec(),
      AdminSecuritySettingsModel.findOne({ key: "security" }).lean().exec(),
    ]);
    const ranges = (kind: IpRuleKind) =>
      rules.filter((r) => r.kind === kind).flatMap((r) => parseIpRange(r.range) ?? []);
    this.snapshot = {
      allowlistEnabled: settings?.allowlistEnabled ?? false,
      allow: ranges("allow"),
      block: ranges("block"),
      loadedAt: Date.now(),
    };
    return this.snapshot;
  }
}
