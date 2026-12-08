import { describe, expect, it } from "vitest";
import { AdminModel } from "../../src/modules/admin/admin.model.js";
import { AuditLogModel } from "../../src/modules/admin/audit/auditLog.model.js";
import { adminCookie, ADMIN_PASSWORD, createAdmin } from "../helpers/admin.js";
import { testApp } from "../helpers/testApp.js";

const BOSS = "boss@example.com";
const TEAM = "/v1/admin/team";

async function asBoss() {
  const boss = await createAdmin({ email: BOSS, role: "super_admin" });
  return { boss, cookie: await adminCookie(BOSS), app: testApp() };
}

const signIn = (email: string, password: string) =>
  testApp().post("/v1/admin/auth/login").send({ email, password });

function sessionCookie(res: { headers: Record<string, unknown> }): string {
  const cookie = (res.headers["set-cookie"] as string[]).find((c) => c.startsWith("of_admin="));
  if (!cookie) throw new Error("No admin cookie set");
  return cookie.split(";")[0]!;
}

describe("who can manage the team", () => {
  it("only super admins can see or change it", async () => {
    await createAdmin({ email: "a@example.com", role: "admin" });
    await createAdmin({ email: "s@example.com", role: "support" });
    for (const email of ["a@example.com", "s@example.com"]) {
      const cookie = await adminCookie(email);
      await testApp().get(TEAM).set("Cookie", cookie).expect(403);
      await testApp()
        .post(TEAM)
        .set("Cookie", cookie)
        .send({ name: "X", email: "x@example.com", role: "support" })
        .expect(403);
    }
    await testApp().get(TEAM).expect(401);
    expect(await AdminModel.countDocuments()).toBe(2);
  });
});

describe("GET /v1/admin/team", () => {
  it("lists members without secrets", async () => {
    const { app, cookie } = await asBoss();
    await createAdmin({ email: "off@example.com", role: "support", isActive: false });
    const res = await app.get(TEAM).set("Cookie", cookie).expect(200);

    expect(res.body.data).toHaveLength(2);
    expect(res.body.data[0]).toEqual({
      id: expect.any(String),
      name: "Admin User",
      email: BOSS,
      role: "super_admin",
      isActive: true,
      twoFactorEnabled: false,
      mustChangePassword: false,
      lockedUntil: null,
      lastLoginAt: expect.any(String),
      createdAt: expect.any(String),
    });
    expect(res.body.data[1]).toMatchObject({ email: "off@example.com", isActive: false });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|totpSecret|backupCodes/);
  });
});

const MEMBER_PASSWORD = "rina-chosen-by-the-boss";

describe("POST /v1/admin/team", () => {
  it("adds a member with the email and password the super admin chose", async () => {
    const { app, cookie } = await asBoss();
    const res = await app
      .post(TEAM)
      .set("Cookie", cookie)
      .send({
        name: "  Rina  ",
        email: "Rina@Example.com",
        role: "support",
        password: MEMBER_PASSWORD,
      })
      .expect(201);

    expect(res.body.data).toMatchObject({
      name: "Rina",
      email: "rina@example.com",
      role: "support",
      isActive: true,
      mustChangePassword: false,
    });
    expect(JSON.stringify(res.body)).not.toContain(MEMBER_PASSWORD);

    // A full account: signs in and uses the panel straight away.
    const login = await signIn("rina@example.com", MEMBER_PASSWORD).expect(200);
    expect(login.body.data.admin.mustChangePassword).toBe(false);
    await testApp().get("/v1/admin/dashboard").set("Cookie", sessionCookie(login)).expect(200);
    const stored = await AdminModel.findOne({ email: "rina@example.com" })
      .select("+passwordHash")
      .lean()
      .exec();
    expect(stored?.passwordHash).toMatch(/^scrypt\$/);
  });

  it("refuses an email already on the team, and bad input", async () => {
    const { app, cookie } = await asBoss();
    const post = (body: Record<string, unknown>) =>
      app
        .post(TEAM)
        .set("Cookie", cookie)
        .send({ password: MEMBER_PASSWORD, ...body });
    await post({ name: "Dup", email: BOSS.toUpperCase(), role: "admin" }).expect(409);
    await post({ name: "", email: "x@example.com", role: "admin" }).expect(400);
    await post({ name: "X", email: "not-an-email", role: "admin" }).expect(400);
    await post({ name: "X", email: "x@example.com", role: "owner" }).expect(400);
    await post({ name: "X", email: "x@example.com", role: "admin", password: "short" }).expect(400);
    await post({ name: "X", email: "x@example.com", role: "admin", password: undefined }).expect(
      400,
    );
    await post({ name: "X", email: "x@example.com", role: "admin", isActive: false }).expect(400);
    expect(await AdminModel.countDocuments()).toBe(1);
  });
});

describe("a password the member must change", () => {
  async function newMember() {
    const { app, cookie } = await asBoss();
    await app
      .post(TEAM)
      .set("Cookie", cookie)
      .send({
        name: "Rina",
        email: "rina@example.com",
        role: "admin",
        password: MEMBER_PASSWORD,
        requireChange: true,
      })
      .expect(201);
    const password = MEMBER_PASSWORD;
    const login = await signIn("rina@example.com", password).expect(200);
    expect(login.body.data.admin.mustChangePassword).toBe(true);
    return { password, cookie: sessionCookie(login) };
  }

  it("opens nothing in the panel until it is changed", async () => {
    const { cookie } = await newMember();
    const blocked = await testApp().get("/v1/admin/dashboard").set("Cookie", cookie).expect(403);
    expect(blocked.body.error.code).toBe("PASSWORD_CHANGE_REQUIRED");
    await testApp().get("/v1/admin/auth/me").set("Cookie", cookie).expect(200);
  });

  it("is replaced by the member's own password, which signs other devices out", async () => {
    const { password, cookie } = await newMember();
    const res = await testApp()
      .post("/v1/admin/auth/password")
      .set("Cookie", cookie)
      .send({ currentPassword: password, newPassword: "my-own-long-password" })
      .expect(200);
    expect(res.body.data.admin.mustChangePassword).toBe(false);

    const fresh = sessionCookie(res);
    await testApp().get("/v1/admin/auth/me").set("Cookie", cookie).expect(401);
    await testApp().get("/v1/admin/dashboard").set("Cookie", fresh).expect(200);
    await signIn("rina@example.com", password).expect(401);
    await signIn("rina@example.com", "my-own-long-password").expect(200);

    const log = await AuditLogModel.findOne({ action: "auth.password_changed" }).lean().exec();
    expect(log).toMatchObject({ outcome: "success", adminEmail: "rina@example.com" });
  });

  it("refuses a wrong current password, a short one, and the same one", async () => {
    const { password, cookie } = await newMember();
    const change = (currentPassword: string, newPassword: string) =>
      testApp()
        .post("/v1/admin/auth/password")
        .set("Cookie", cookie)
        .send({ currentPassword, newPassword });
    const wrong = await change("not-it", "my-own-long-password").expect(400);
    expect(wrong.body.error.code).toBe("WRONG_CURRENT_PASSWORD");
    await change(password, "short").expect(400);
    await change(password, password).expect(400);
    await testApp()
      .post("/v1/admin/auth/password")
      .send({ currentPassword: password, newPassword: "my-own-long-password" })
      .expect(401);
  });
});

describe("PATCH /v1/admin/team/:id", () => {
  it("changes name and role; a new role applies at once by signing the member out", async () => {
    const { app, cookie } = await asBoss();
    const member = await createAdmin({ email: "m@example.com", role: "support" });
    const memberCookie = await adminCookie("m@example.com");

    const renamed = await app
      .patch(`${TEAM}/${member.id}`)
      .set("Cookie", cookie)
      .send({ name: "New Name" })
      .expect(200);
    expect(renamed.body.data.name).toBe("New Name");
    await app.get("/v1/admin/auth/me").set("Cookie", memberCookie).expect(200);

    const promoted = await app
      .patch(`${TEAM}/${member.id}`)
      .set("Cookie", cookie)
      .send({ role: "admin" })
      .expect(200);
    expect(promoted.body.data.role).toBe("admin");
    await app.get("/v1/admin/auth/me").set("Cookie", memberCookie).expect(401);
  });

  it("switching a member off signs them out and blocks sign-in; on again restores it", async () => {
    const { app, cookie } = await asBoss();
    const member = await createAdmin({ email: "m@example.com" });
    const memberCookie = await adminCookie("m@example.com");

    await app
      .patch(`${TEAM}/${member.id}`)
      .set("Cookie", cookie)
      .send({ isActive: false })
      .expect(200);
    await app.get("/v1/admin/auth/me").set("Cookie", memberCookie).expect(401);
    await signIn("m@example.com", ADMIN_PASSWORD).expect(401);

    await app.patch(`${TEAM}/${member.id}`).set("Cookie", cookie).send({ isActive: true });
    await signIn("m@example.com", ADMIN_PASSWORD).expect(200);
  });

  it("nobody changes their own role or access, so a super admin always remains", async () => {
    const { app, cookie, boss } = await asBoss();
    const self = (body: Record<string, unknown>) =>
      app.patch(`${TEAM}/${boss.id}`).set("Cookie", cookie).send(body);
    await self({ role: "admin" }).expect(403);
    await self({ isActive: false }).expect(403);
    await self({ name: "Still Boss" }).expect(200);
    expect((await AdminModel.findById(boss.id).lean().exec())?.role).toBe("super_admin");
  });

  it("rejects unknown members, empty and unknown changes", async () => {
    const { app, cookie, boss } = await asBoss();
    const patch = (id: string, body: Record<string, unknown>) =>
      app.patch(`${TEAM}/${id}`).set("Cookie", cookie).send(body);
    await patch("a".repeat(24), { name: "X" }).expect(404);
    await patch("nope", { name: "X" }).expect(400);
    await patch(boss.id, {}).expect(400);
    await patch(boss.id, { passwordHash: "x" }).expect(400);
  });
});

describe("resets", () => {
  it("reset-password sets the password the super admin chose and ends the member's sessions", async () => {
    const { app, cookie, boss } = await asBoss();
    const member = await createAdmin({ email: "m@example.com" });
    const memberCookie = await adminCookie("m@example.com");
    await AdminModel.updateOne(
      { _id: member._id },
      { lockedUntil: new Date(Date.now() + 3_600_000) },
    ).exec();
    const reset = (id: string, body: Record<string, unknown>) =>
      app.post(`${TEAM}/${id}/reset-password`).set("Cookie", cookie).send(body);

    await reset(member.id, { password: "short" }).expect(400);
    await reset(member.id, {}).expect(400);
    const res = await reset(member.id, { password: "a-brand-new-password" }).expect(200);
    expect(res.body.data).toMatchObject({ mustChangePassword: false, lockedUntil: null });
    expect(JSON.stringify(res.body)).not.toContain("a-brand-new-password");

    await app.get("/v1/admin/auth/me").set("Cookie", memberCookie).expect(401);
    await signIn("m@example.com", ADMIN_PASSWORD).expect(401);
    await signIn("m@example.com", "a-brand-new-password").expect(200);

    const forced = await reset(member.id, {
      password: "another-new-password",
      requireChange: true,
    }).expect(200);
    expect(forced.body.data.mustChangePassword).toBe(true);
    await reset(boss.id, { password: "a-brand-new-password" }).expect(403);
  });

  it("reset-2fa removes the authenticator and ends the member's sessions", async () => {
    const { app, cookie, boss } = await asBoss();
    const member = await createAdmin({ email: "m@example.com" });
    const memberCookie = await adminCookie("m@example.com");
    await AdminModel.updateOne(
      { _id: member._id },
      { totpEnabledAt: new Date(), totpSecret: "v1.x.y.z" },
    ).exec();

    const res = await app.post(`${TEAM}/${member.id}/reset-2fa`).set("Cookie", cookie).expect(200);
    expect(res.body.data.twoFactorEnabled).toBe(false);
    await app.get("/v1/admin/auth/me").set("Cookie", memberCookie).expect(401);
    await app.post(`${TEAM}/${boss.id}/reset-2fa`).set("Cookie", cookie).expect(403);
  });

  it("sign-out ends the member's sessions and nothing else", async () => {
    const { app, cookie } = await asBoss();
    const member = await createAdmin({ email: "m@example.com" });
    const memberCookie = await adminCookie("m@example.com");
    await app.post(`${TEAM}/${member.id}/sign-out`).set("Cookie", cookie).expect(200);
    await app.get("/v1/admin/auth/me").set("Cookie", memberCookie).expect(401);
    await signIn("m@example.com", ADMIN_PASSWORD).expect(200);
    await app
      .post(`${TEAM}/${"b".repeat(24)}/sign-out`)
      .set("Cookie", cookie)
      .expect(404);
  });
});

describe("audit", () => {
  it("records every team change against the super admin, with the member as target", async () => {
    const { app, cookie } = await asBoss();
    const member = await createAdmin({ email: "m@example.com" });
    await app
      .post(TEAM)
      .set("Cookie", cookie)
      .send({ name: "N", email: "n@example.com", role: "support", password: MEMBER_PASSWORD });
    await app.patch(`${TEAM}/${member.id}`).set("Cookie", cookie).send({ role: "support" });
    await app
      .post(`${TEAM}/${member.id}/reset-password`)
      .set("Cookie", cookie)
      .send({ password: MEMBER_PASSWORD });
    await app.post(`${TEAM}/${member.id}/reset-2fa`).set("Cookie", cookie);
    await app.post(`${TEAM}/${member.id}/sign-out`).set("Cookie", cookie);

    await expect
      .poll(async () =>
        (
          await AuditLogModel.find({ action: /^team\./ })
            .lean()
            .exec()
        )
          .map((l) => l.action)
          .sort(),
      )
      .toEqual([
        "team.create",
        "team.reset-2fa",
        "team.reset-password",
        "team.sign-out",
        "team.update",
      ]);
    const reset = await AuditLogModel.findOne({ action: "team.reset-password" }).lean().exec();
    expect(reset).toMatchObject({ adminEmail: BOSS, targetId: member.id, outcome: "success" });
    expect(JSON.stringify(await AuditLogModel.find().lean().exec())).not.toMatch(
      /temporaryPassword/,
    );
  });
});
