/**
 * Way back in when the IP rules lock everyone out (e.g. the office address changed):
 * switches the allowed list off and removes every blocked address. Allowed-list
 * entries are kept, so the list can be corrected and switched back on.
 *
 *   npm run admin:ip-reset
 */
import { connectDatabase, disconnectDatabase } from "../config/db.js";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import {
  AdminIpRuleModel,
  AdminSecuritySettingsModel,
} from "../modules/admin/security/ipRule.model.js";

async function main(): Promise<void> {
  await connectDatabase(env.MONGODB_URI);
  await AdminSecuritySettingsModel.updateOne(
    { key: "security" },
    { $set: { allowlistEnabled: false } },
    { upsert: true },
  ).exec();
  const { deletedCount } = await AdminIpRuleModel.deleteMany({ kind: "block" }).exec();
  logger.info(
    { blockedRemoved: deletedCount },
    "Allowed list switched off and blocked addresses removed (takes effect within seconds)",
  );
}

main()
  .catch((error: unknown) => {
    logger.error({ err: error }, "Could not reset the admin IP rules");
    process.exitCode = 1;
  })
  .finally(() => disconnectDatabase());
