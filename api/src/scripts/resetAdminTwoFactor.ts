/**
 * Removes an admin's authenticator, for someone who lost their phone and their backup
 * codes. They are signed out everywhere and set a new authenticator up at next sign-in.
 *
 *   ADMIN_EMAIL=ops@example.com npm run admin:reset-2fa
 */
import { z } from "zod";
import { connectDatabase, disconnectDatabase } from "../config/db.js";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { AdminRepository } from "../modules/admin/admin.repository.js";

const input = z.object({ ADMIN_EMAIL: z.email() }).parse(process.env);

async function main(): Promise<void> {
  await connectDatabase(env.MONGODB_URI);
  const admins = new AdminRepository();
  const email = input.ADMIN_EMAIL.toLowerCase();
  const admin = await admins.findByEmailWithPassword(email);
  if (!admin) throw new Error(`No admin with email ${input.ADMIN_EMAIL}`);
  await admins.resetTwoFactor(admin._id.toString());
  logger.info({ email }, "Authenticator removed; the admin sets a new one up at next sign-in");
}

main()
  .catch((error: unknown) => {
    logger.error({ err: error }, "Could not reset the authenticator");
    process.exitCode = 1;
  })
  .finally(() => disconnectDatabase());
