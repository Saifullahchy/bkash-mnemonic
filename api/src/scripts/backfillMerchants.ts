/**
 * One-time (re-runnable) step after adding saved merchants: creates a merchant for
 * each merchant name used by existing campaigns and links them.   npm run merchants:backfill
 */
import { connectDatabase, disconnectDatabase } from "../config/db.js";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { backfillMerchants } from "./lib/backfillMerchants.js";

connectDatabase(env.MONGODB_URI)
  .then(backfillMerchants)
  .then((result) => logger.info(result, "Merchants backfilled"))
  .catch((error: unknown) => {
    logger.error({ err: error }, "Merchant backfill failed");
    process.exitCode = 1;
  })
  .finally(() => disconnectDatabase());
