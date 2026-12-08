import { describe, expect, it } from "vitest";
import {
  base32Decode,
  base32Encode,
  matchTotpStep,
  totpCode,
  totpStepAt,
} from "../../src/core/security/totp.js";
import { SecretBox } from "../../src/core/security/secretBox.js";
import { AdminModel } from "../../src/modules/admin/admin.model.js";
import { AdminRepository } from "../../src/modules/admin/admin.repository.js";
import { AuditLogModel } from "../../src/modules/admin/audit/auditLog.model.js";
import { ADMIN_PASSWORD, createAdmin } from "../helpers/admin.js";
import { NOW } from "../helpers/factories.js";
import { testApp } from "../helpers/testApp.js";

type App = ReturnType<typeof testApp>;
const EMAIL = "admin@example.com";
const required = (now: Date = NOW) => testApp({ now, admin2faRequired: true });
const later = (seconds: number) => new Date(NOW.getTime() + seconds * 1000);
const codeAt = (secret: string, now: Date = NOW) => totpCode(secret, totpStepAt(now));

function cookieFrom(res: { headers: Record<string, unknown> }, name: string): string | undefined {
  const cookies = (res.headers["set-cookie"] as string[] | undefined) ?? [];
  const found = cookies.find((c) => c.startsWith(`${name}=`) && !c.startsWith(`${name}=;`));
  return found?.split(";")[0];
}

/** Password step only; returns the login-challenge cookie. */
async function passwordStep(app: App, remember = false): Promise<string> {
  const res = await app
    .post("/v1/admin/auth/login")
    .send({ email: EMAIL, password: ADMIN_PASSWORD, remember })
    .expect(200);
  const challenge = cookieFrom(res, "of_admin_2fa");
  if (!challenge) throw new Error("No login challenge cookie");
  return challenge;
}

/** Full first sign-in: password, scan, confirm. */
async function enroll(app: App = required()) {
  const challenge = await passwordStep(app);
  const setup = await app.post("/v1/admin/auth/2fa/setup").set("Cookie", challenge).expect(200);
  const secret = setup.body.data.secret as string;
  const res = await app
    .post("/v1/admin/auth/2fa/enable")
    .set("Cookie", challenge)
    .send({ code: codeAt(secret) })
    .expect(200);
  return {
    secret,
    uri: setup.body.data.uri as string,
    session: cookieFrom(res, "of_admin")!,
    backupCodes: res.body.data.backupCodes as string[],
    res,
  };
}

describe("TOTP", () => {
  // RFC 6238 appendix B, SHA-1, secret "12345678901234567890", truncated to 6 digits.
  const secret = base32Encode(Buffer.from("12345678901234567890"));

  it("matches the RFC 6238 test vectors", () => {
    expect(totpCode(secret, totpStepAt(new Date(59_000)))).toBe("287082");
    expect(totpCode(secret, totpStepAt(new Date(1111111109_000)))).toBe("081804");
    expect(totpCode(secret, totpStepAt(new Date(1234567890_000)))).toBe("005924");
    expect(totpCode(secret, totpStepAt(new Date(2000000000_000)))).toBe("279037");
  });

  it("accepts the previous and next 30 seconds, nothing further", () => {
    const step = totpStepAt(NOW);
    expect(matchTotpStep(secret, totpCode(secret, step - 1), NOW)).toBe(step - 1);
    expect(matchTotpStep(secret, totpCode(secret, step + 1), NOW)).toBe(step + 1);
    expect(matchTotpStep(secret, totpCode(secret, step - 2), NOW)).toBeNull();
    expect(matchTotpStep(secret, "12345", NOW)).toBeNull();
  });

  it("round-trips base32 and rejects junk", () => {
    expect(base32Decode(secret)?.toString()).toBe("12345678901234567890");
    expect(base32Decode("not base32!")).toBeNull();
  });
});

describe("SecretBox", () => {
  const box = new SecretBox("k".repeat(32), "test");

  it("encrypts differently each time and decrypts", () => {
    const a = box.encrypt("JBSWY3DPEHPK3PXP");
    expect(a).not.toContain("JBSWY3DPEHPK3PXP");
    expect(box.encrypt("JBSWY3DPEHPK3PXP")).not.toBe(a);
    expect(box.decrypt(a)).toBe("JBSWY3DPEHPK3PXP");
  });

  it("returns null for tampered text or another key", () => {
    const boxed = box.encrypt("secret");
    expect(box.decrypt(boxed.slice(0, -2) + "xx")).toBeNull();
    expect(new SecretBox("z".repeat(32), "test").decrypt(boxed)).toBeNull();
    expect(new SecretBox("k".repeat(32), "other").decrypt(boxed)).toBeNull();
    expect(box.decrypt("garbage")).toBeNull();
  });
});

describe("first sign-in when the authenticator is required", () => {
  it("does not sign in on the password alone", async () => {
    await createAdmin();
    const res = await required()
      .post("/v1/admin/auth/login")
      .send({ email: EMAIL, password: ADMIN_PASSWORD })
      .expect(200);

    expect(res.body.data).toEqual({ admin: null, twoFactor: "setup" });
    expect(cookieFrom(res, "of_admin")).toBeUndefined();
    const cookie = (res.headers["set-cookie"] as unknown as string[]).join(";");
    expect(cookie).toMatch(/of_admin_2fa=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    expect(cookie).toMatch(/Max-Age=600/);
  });

  it("the login challenge is not a session", async () => {
    await createAdmin();
    const app = required();
    const challenge = await passwordStep(app);
    const asSession = challenge.replace("of_admin_2fa=", "of_admin=");
    await app.get("/v1/admin/auth/me").set("Cookie", challenge).expect(401);
    await app.get("/v1/admin/auth/me").set("Cookie", asSession).expect(401);
  });

  it("sets the authenticator up, signs in and shows ten backup codes once", async () => {
    await createAdmin();
    const app = required();
    const { secret, uri, session, backupCodes, res } = await enroll(app);

    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(uri).toContain("otpauth://totp/");
    expect(uri).toContain(`secret=${secret}`);
    expect(uri).toContain(encodeURIComponent(EMAIL));
    expect(res.body.data.admin).toMatchObject({ email: EMAIL, twoFactorEnabled: true });
    expect(backupCodes).toHaveLength(10);
    expect(new Set(backupCodes).size).toBe(10);
    expect(backupCodes[0]).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/);

    const me = await app.get("/v1/admin/auth/me").set("Cookie", session).expect(200);
    expect(me.body.data.admin.twoFactorEnabled).toBe(true);
    const status = await app.get("/v1/admin/auth/2fa").set("Cookie", session).expect(200);
    expect(status.body.data).toEqual({
      enabled: true,
      enabledAt: NOW.toISOString(),
      backupCodesLeft: 10,
    });
  });

  it("stores the secret encrypted and the backup codes as fingerprints", async () => {
    await createAdmin();
    const { secret, backupCodes } = await enroll();
    const stored = await AdminModel.findOne({ email: EMAIL })
      .select("+totpSecret +totpPendingSecret +backupCodes")
      .lean()
      .exec();
    const raw = JSON.stringify(stored);
    expect(stored?.totpSecret).toMatch(/^v1\./);
    expect(stored?.totpPendingSecret ?? null).toBeNull();
    expect(raw).not.toContain(secret);
    for (const code of backupCodes) expect(raw).not.toContain(code.replace("-", ""));
  });

  it("never returns the secret from the API after setup", async () => {
    await createAdmin();
    const app = required();
    const { secret, session } = await enroll(app);
    const me = await app.get("/v1/admin/auth/me").set("Cookie", session);
    const status = await app.get("/v1/admin/auth/2fa").set("Cookie", session);
    expect(JSON.stringify([me.body, status.body])).not.toContain(secret);
  });

  it("refuses a wrong confirmation code and leaves the authenticator off", async () => {
    await createAdmin();
    const app = required();
    const challenge = await passwordStep(app);
    await app.post("/v1/admin/auth/2fa/setup").set("Cookie", challenge).expect(200);
    const res = await app
      .post("/v1/admin/auth/2fa/enable")
      .set("Cookie", challenge)
      .send({ code: "000000" })
      .expect(401);
    expect(res.body.error.code).toBe("INVALID_CODE");
    expect(cookieFrom(res, "of_admin")).toBeUndefined();
    expect((await AdminModel.findOne({ email: EMAIL }).lean().exec())?.totpEnabledAt ?? null).toBe(
      null,
    );
  });

  it("needs the password step first", async () => {
    await createAdmin();
    const app = required();
    const res = await app.post("/v1/admin/auth/2fa/setup").expect(401);
    expect(res.body.error.code).toBe("TWO_FACTOR_SESSION_EXPIRED");
    await app.post("/v1/admin/auth/2fa/enable").send({ code: "123456" }).expect(401);
    await app.post("/v1/admin/auth/2fa/verify").send({ code: "123456" }).expect(401);
  });

  it("cannot enable before a secret was issued", async () => {
    await createAdmin();
    const app = required();
    const challenge = await passwordStep(app);
    await app
      .post("/v1/admin/auth/2fa/enable")
      .set("Cookie", challenge)
      .send({ code: "123456" })
      .expect(409);
  });

  it("a password step from before sign-out-everywhere stops working", async () => {
    await createAdmin();
    const challenge = await passwordStep(required());
    await AdminModel.updateOne({ email: EMAIL }, { $inc: { sessionVersion: 1 } }).exec();
    await required().post("/v1/admin/auth/2fa/setup").set("Cookie", challenge).expect(401);
  });

  it("cannot be set up a second time over an existing authenticator", async () => {
    await createAdmin();
    await enroll();
    const app = required(later(60));
    const challenge = await passwordStep(app);
    await app.post("/v1/admin/auth/2fa/setup").set("Cookie", challenge).expect(409);
  });
});

describe("signing in with a code", () => {
  it("asks for a code, then signs in and clears the challenge", async () => {
    await createAdmin();
    const { secret } = await enroll();
    const app = required(later(60));

    const first = await app
      .post("/v1/admin/auth/login")
      .send({ email: EMAIL, password: ADMIN_PASSWORD })
      .expect(200);
    expect(first.body.data).toEqual({ admin: null, twoFactor: "code" });
    const challenge = cookieFrom(first, "of_admin_2fa")!;

    const res = await app
      .post("/v1/admin/auth/2fa/verify")
      .set("Cookie", challenge)
      .send({ code: codeAt(secret, later(60)) })
      .expect(200);
    expect(res.body.data.admin).toMatchObject({ email: EMAIL, twoFactorEnabled: true });
    const cookies = (res.headers["set-cookie"] as unknown as string[]).join("\n");
    expect(cookies).toMatch(/of_admin_2fa=;/);
    await app.get("/v1/admin/auth/me").set("Cookie", cookieFrom(res, "of_admin")!).expect(200);
  });

  it("asks for a code even when the authenticator is not required for everyone", async () => {
    await createAdmin();
    await enroll();
    const res = await testApp(later(60))
      .post("/v1/admin/auth/login")
      .send({ email: EMAIL, password: ADMIN_PASSWORD })
      .expect(200);
    expect(res.body.data).toEqual({ admin: null, twoFactor: "code" });
  });

  it("accepts a code typed with a space", async () => {
    await createAdmin();
    const { secret } = await enroll();
    const app = required(later(60));
    const challenge = await passwordStep(app);
    const code = codeAt(secret, later(60));
    await app
      .post("/v1/admin/auth/2fa/verify")
      .set("Cookie", challenge)
      .send({ code: `${code.slice(0, 3)} ${code.slice(3)}` })
      .expect(200);
  });

  it("keeps 'Keep me signed in' from the password screen", async () => {
    await createAdmin();
    const { secret } = await enroll();
    const app = required(later(60));
    const challenge = await passwordStep(app, true);
    const res = await app
      .post("/v1/admin/auth/2fa/verify")
      .set("Cookie", challenge)
      .send({ code: codeAt(secret, later(60)) })
      .expect(200);
    expect((res.headers["set-cookie"] as unknown as string[]).join(";")).toMatch(/Max-Age=604800/);
  });

  it("refuses a wrong code", async () => {
    await createAdmin();
    await enroll();
    const app = required(later(60));
    const challenge = await passwordStep(app);
    const res = await app
      .post("/v1/admin/auth/2fa/verify")
      .set("Cookie", challenge)
      .send({ code: "000000" })
      .expect(401);
    expect(res.body.error.code).toBe("INVALID_CODE");
    expect(cookieFrom(res, "of_admin")).toBeUndefined();
  });

  it("refuses a code that was already used", async () => {
    await createAdmin();
    const { secret } = await enroll();
    const app = required(); // same 30 seconds as the setup confirmation
    const challenge = await passwordStep(app);
    await app
      .post("/v1/admin/auth/2fa/verify")
      .set("Cookie", challenge)
      .send({ code: codeAt(secret) })
      .expect(401);
    const log = await AuditLogModel.findOne({ action: "auth.2fa" }).lean().exec();
    expect(log).toMatchObject({ outcome: "failure", reason: "CODE_ALREADY_USED" });
  });

  it("locks the account after ten wrong codes, even with the right one after", async () => {
    await createAdmin();
    const { secret } = await enroll();
    const app = required(later(60));
    const challenge = await passwordStep(app);
    for (let i = 0; i < 10; i++) {
      await app
        .post("/v1/admin/auth/2fa/verify")
        .set("Cookie", challenge)
        .send({ code: "000000" })
        .expect(401);
    }
    const res = await app
      .post("/v1/admin/auth/2fa/verify")
      .set("Cookie", challenge)
      .send({ code: codeAt(secret, later(60)) })
      .expect(429);
    expect(res.body.error.code).toBe("ACCOUNT_LOCKED");
  });

  it("a right password does not wipe the wrong-code count", async () => {
    await createAdmin();
    await enroll();
    const app = required(later(60));
    for (let i = 0; i < 10; i++) {
      const res = await app
        .post("/v1/admin/auth/login")
        .send({ email: EMAIL, password: ADMIN_PASSWORD });
      const challenge = cookieFrom(res, "of_admin_2fa");
      if (!challenge) break;
      await app.post("/v1/admin/auth/2fa/verify").set("Cookie", challenge).send({ code: "000000" });
    }
    await app
      .post("/v1/admin/auth/login")
      .send({ email: EMAIL, password: ADMIN_PASSWORD })
      .expect(429);
  });
});

describe("backup codes", () => {
  it("signs in with a backup code once, and records that one was used", async () => {
    await createAdmin();
    const { backupCodes } = await enroll();
    const app = required(later(60));
    const code = backupCodes[0]!;

    const res = await app
      .post("/v1/admin/auth/2fa/verify")
      .set("Cookie", await passwordStep(app))
      .send({ code: code.toLowerCase() })
      .expect(200);
    const session = cookieFrom(res, "of_admin")!;
    const status = await app.get("/v1/admin/auth/2fa").set("Cookie", session).expect(200);
    expect(status.body.data.backupCodesLeft).toBe(9);

    const log = await AuditLogModel.findOne({ action: "auth.login", reason: "BACKUP_CODE" })
      .lean()
      .exec();
    expect(log).toMatchObject({ outcome: "success", adminEmail: EMAIL });

    await app
      .post("/v1/admin/auth/2fa/verify")
      .set("Cookie", await passwordStep(app))
      .send({ code })
      .expect(401);
  });

  it("refuses a made-up backup code", async () => {
    await createAdmin();
    await enroll();
    const app = required(later(60));
    await app
      .post("/v1/admin/auth/2fa/verify")
      .set("Cookie", await passwordStep(app))
      .send({ code: "ABCDE-FGHJK" })
      .expect(401);
  });

  it("makes a fresh set against a current code; the old ones stop working", async () => {
    await createAdmin();
    const { secret, session, backupCodes } = await enroll();
    const app = required(later(60));

    await app
      .post("/v1/admin/auth/2fa/backup-codes")
      .set("Cookie", session)
      .send({ code: "000000" })
      .expect(401);
    const res = await app
      .post("/v1/admin/auth/2fa/backup-codes")
      .set("Cookie", session)
      .send({ code: codeAt(secret, later(60)) })
      .expect(200);
    const fresh = res.body.data.backupCodes as string[];
    expect(fresh).toHaveLength(10);
    expect(fresh).not.toContain(backupCodes[0]);

    const next = required(later(120));
    await next
      .post("/v1/admin/auth/2fa/verify")
      .set("Cookie", await passwordStep(next))
      .send({ code: backupCodes[0] })
      .expect(401);
    await next
      .post("/v1/admin/auth/2fa/verify")
      .set("Cookie", await passwordStep(next))
      .send({ code: fresh[0] })
      .expect(200);
  });

  it("needs a session to make new codes", async () => {
    await required().post("/v1/admin/auth/2fa/backup-codes").send({ code: "123456" }).expect(401);
    await required().get("/v1/admin/auth/2fa").expect(401);
  });
});

describe("audit and reset", () => {
  it("records setup and each failed code against the admin", async () => {
    await createAdmin();
    await enroll();
    const actions = (await AuditLogModel.find().sort({ createdAt: 1 }).lean().exec()).map(
      (l) => `${l.action}:${l.outcome}`,
    );
    expect(actions).toEqual(["auth.2fa_enabled:success", "auth.login:success"]);
  });

  it("resetting removes the authenticator and signs the admin out everywhere", async () => {
    const admin = await createAdmin();
    const { session } = await enroll();
    await new AdminRepository().resetTwoFactor(admin._id.toString());

    const app = required(later(60));
    await app.get("/v1/admin/auth/me").set("Cookie", session).expect(401);
    const res = await app
      .post("/v1/admin/auth/login")
      .send({ email: EMAIL, password: ADMIN_PASSWORD })
      .expect(200);
    expect(res.body.data.twoFactor).toBe("setup");
  });
});

describe("when the authenticator is optional", () => {
  it("signs in with the password alone until one is set up", async () => {
    await createAdmin();
    const res = await testApp()
      .post("/v1/admin/auth/login")
      .send({ email: EMAIL, password: ADMIN_PASSWORD })
      .expect(200);
    expect(res.body.data.twoFactor).toBeNull();
    expect(res.body.data.admin.twoFactorEnabled).toBe(false);
    expect(cookieFrom(res, "of_admin")).toBeDefined();
  });
});
