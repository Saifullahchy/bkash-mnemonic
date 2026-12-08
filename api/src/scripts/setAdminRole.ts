/**
 * Changes an existing admin's role, e.g. to promote the first super admin:
 *
 *   ADMIN_EMAIL=ops@example.com ADMIN_ROLE=super_admin npm run admin:role
 *
 * Refuses to demote the last active super admin, so the team page can never be
 * left without anyone able to manage it.
 */
import { z } from "zod";
import { connectDatabase, disconnectDatabase } from "../config/db.js";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { ADMIN_ROLES, AdminModel } from "../modules/admin/admin.model.js";

const input = z
  .object({ ADMIN_EMAIL: z.email(), ADMIN_ROLE: z.enum(ADMIN_ROLES) })
  .parse(process.env);

async function main(): Promise<void> {
  await connectDatabase(env.MONGODB_URI);
  const email = input.ADMIN_EMAIL.toLowerCase();
  const admin = await AdminModel.findOne({ email }).exec();
  if (!admin) throw new Error(`No admin with email ${input.ADMIN_EMAIL}`);

  if (admin.role === "super_admin" && input.ADMIN_ROLE !== "super_admin") {
    const others = await AdminModel.countDocuments({
      role: "super_admin",
      isActive: true,
      _id: { $ne: admin._id },
    }).exec();
    if (others === 0) throw new Error("This is the last active super admin; promote another first");
  }

  const previous = admin.role;
  admin.role = input.ADMIN_ROLE;
  await admin.save();
  logger.info({ email, from: previous, to: input.ADMIN_ROLE }, "Admin role changed");
}

main()
  .catch((error: unknown) => {
    logger.error({ err: error }, "Could not change the admin role");
    process.exitCode = 1;
  })
  .finally(() => disconnectDatabase());
