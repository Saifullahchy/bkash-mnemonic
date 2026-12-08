import { describe, expect, it, vi } from "vitest";
import { AdminModel } from "../../src/modules/admin/admin.model.js";
import { AuditLogModel } from "../../src/modules/admin/audit/auditLog.model.js";
import { describeAdminRequest } from "../../src/modules/admin/audit/auditTrail.js";
import { adminCookie, ADMIN_PASSWORD, createAdmin } from "../helpers/admin.js";
import { testApp } from "../helpers/testApp.js";

const OTP_BODY = {
  en: "Your code is {OTP}.",
  bn: "আপনার কোড {OTP}।",
  language: "en",
};
const saveOtp = (cookie: string) =>
  testApp().put("/v1/admin/otp").set("Cookie", cookie).send(OTP_BODY);

/** The trail is written after the response is sent, so wait for it to land. */
const logged = (filter: Record<string, unknown>, count = 1) =>
  vi.waitFor(async () => {
    const entries = await AuditLogModel.find(filter).sort({ createdAt: 1, _id: 1 }).lean();
    expect(entries).toHaveLength(count);
    return entries;
  });

describe("admin roles", () => {
  it("lets a super admin do everything an admin can; support stays read-only", async () => {
    await createAdmin({ email: "root@example.com", role: "super_admin" });
    await createAdmin({ email: "admin@example.com", role: "admin" });
    await createAdmin({ email: "help@example.com", role: "support" });

    await saveOtp(await adminCookie("root@example.com")).expect(200);
    await saveOtp(await adminCookie("admin@example.com")).expect(200);
    const refused = await saveOtp(await adminCookie("help@example.com")).expect(403);
    expect(refused.body.error.code).toBe("FORBIDDEN");
  });
});

describe("signing out everywhere", () => {
  it("ends every session of the account at once, and a new sign-in works", async () => {
    await createAdmin();
    const laptop = await adminCookie();
    const phone = await adminCookie();
    const me = (cookie: string) => testApp().get("/v1/admin/auth/me").set("Cookie", cookie);
    await me(phone).expect(200);

    await testApp().post("/v1/admin/auth/logout-all").set("Cookie", laptop).expect(200);

    await me(laptop).expect(401);
    await me(phone).expect(401);
    await me(await adminCookie()).expect(200);
    await logged({ action: "auth.logout_all", outcome: "success" });
  });

  it("does not touch other accounts", async () => {
    await createAdmin({ email: "a@example.com" });
    await createAdmin({ email: "b@example.com" });
    const a = await adminCookie("a@example.com");
    const b = await adminCookie("b@example.com");

    await testApp().post("/v1/admin/auth/logout-all").set("Cookie", a).expect(200);
    await testApp().get("/v1/admin/auth/me").set("Cookie", b).expect(200);
  });

  it("needs a session", async () => {
    await testApp().post("/v1/admin/auth/logout-all").expect(401);
  });
});

describe("audit log: sign-ins", () => {
  const login = (email: string, password: string) =>
    testApp()
      .post("/v1/admin/auth/login")
      .set("User-Agent", "AuditTest/1.0")
      .send({ email, password });

  it("records a successful sign-in with who, where and what browser", async () => {
    const admin = await createAdmin();
    await login("admin@example.com", ADMIN_PASSWORD).expect(200);

    const [entry] = await logged({ action: "auth.login" });
    expect(entry).toMatchObject({
      adminId: admin._id,
      adminEmail: "admin@example.com",
      adminName: "Admin User",
      outcome: "success",
      method: "POST",
      path: "/v1/admin/auth/login",
      status: 200,
      reason: null,
      userAgent: "AuditTest/1.0",
    });
    expect(entry!.ip).not.toBe("");
  });

  it("keeps the real reason for a refused sign-in while the caller sees one vague error", async () => {
    await createAdmin();
    await createAdmin({ email: "off@example.com", isActive: false });

    const wrong = await login("admin@example.com", "nope").expect(401);
    const unknown = await login("ghost@example.com", "nope").expect(401);
    const disabled = await login("off@example.com", ADMIN_PASSWORD).expect(401);
    expect(unknown.body.error.code).toBe(wrong.body.error.code);
    expect(disabled.body.error.message).toBe(wrong.body.error.message);

    const entries = await logged({ action: "auth.login", outcome: "failure" }, 3);
    expect(entries.map((e) => [e.adminEmail, e.reason, e.status])).toEqual([
      ["admin@example.com", "WRONG_PASSWORD", 401],
      ["ghost@example.com", "UNKNOWN_EMAIL", 401],
      ["off@example.com", "ACCOUNT_DISABLED", 401],
    ]);
    expect(entries[1]!.adminId).toBeNull();
    expect(JSON.stringify(entries)).not.toContain("nope");
  });

  it("records a sign-in refused because the account is locked", async () => {
    const admin = await createAdmin();
    await AdminModel.updateOne(
      { _id: admin._id },
      { lockedUntil: new Date(Date.now() + 10 * 365 * 24 * 60 * 60_000) },
    );
    await login("admin@example.com", ADMIN_PASSWORD).expect(429);
    const [entry] = await logged({ action: "auth.login" });
    expect(entry).toMatchObject({ outcome: "failure", reason: "ACCOUNT_LOCKED", status: 429 });
  });

  it("records who signed out, and nothing for a visitor without a session", async () => {
    await createAdmin();
    const cookie = await adminCookie();
    await testApp().post("/v1/admin/auth/logout").expect(200);
    await testApp().post("/v1/admin/auth/logout").set("Cookie", cookie).expect(200);

    const [entry] = await logged({ action: "auth.logout" });
    expect(entry).toMatchObject({ adminEmail: "admin@example.com", outcome: "success" });
  });
});

describe("audit log: changes in the panel", () => {
  it("records a change with its outcome, and never the request body", async () => {
    const admin = await createAdmin();
    await saveOtp(await adminCookie()).expect(200);

    const [entry] = await logged({ action: "otp.update" });
    expect(entry).toMatchObject({
      adminId: admin._id,
      outcome: "success",
      method: "PUT",
      path: "/v1/admin/otp",
      status: 200,
      targetId: null,
    });
    expect(JSON.stringify(entry)).not.toContain("Your code is");
  });

  it("records an attempt the role does not allow as a failure", async () => {
    await createAdmin({ email: "help@example.com", role: "support" });
    await saveOtp(await adminCookie("help@example.com")).expect(403);

    const [entry] = await logged({ action: "otp.update" });
    expect(entry).toMatchObject({
      adminEmail: "help@example.com",
      outcome: "failure",
      status: 403,
    });
  });

  it("does not record pages that are only read, or requests without a session", async () => {
    await createAdmin();
    const cookie = await adminCookie();
    await testApp().get("/v1/admin/otp").set("Cookie", cookie).expect(200);
    await testApp().put("/v1/admin/otp").send(OTP_BODY).expect(401);
    await saveOtp(cookie).expect(200); // a marker, so we know the trail has caught up

    await logged({ action: "otp.update" });
    expect(await AuditLogModel.countDocuments({ action: { $ne: "auth.login" } })).toBe(1);
  });
});

describe("naming admin requests", () => {
  const ID = "6b0d0ef31feebb7cc4d95264";
  it.each([
    ["POST", "/v1/admin/campaigns", "campaigns.create", "/v1/admin/campaigns", null],
    ["PATCH", `/v1/admin/campaigns/${ID}`, "campaigns.update", "/v1/admin/campaigns/:id", ID],
    ["DELETE", `/v1/admin/campaigns/${ID}`, "campaigns.delete", "/v1/admin/campaigns/:id", ID],
    [
      "POST",
      `/v1/admin/campaigns/${ID}/publish`,
      "campaigns.publish",
      "/v1/admin/campaigns/:id/publish",
      ID,
    ],
    [
      "PATCH",
      `/v1/admin/campaigns/${ID}/active?x=1`,
      "campaigns.active",
      "/v1/admin/campaigns/:id/active",
      ID,
    ],
    [
      "DELETE",
      `/v1/admin/homepage/images/${ID}`,
      "homepage.images.delete",
      "/v1/admin/homepage/images/:id",
      ID,
    ],
    ["PUT", "/v1/admin/content/terms", "content.terms.update", "/v1/admin/content/terms", null],
    [
      "POST",
      "/v1/admin/moderation/scan",
      "moderation.scan.create",
      "/v1/admin/moderation/scan",
      null,
    ],
    [
      "POST",
      `/v1/admin/participants/${ID}/reinstate`,
      "participants.reinstate",
      "/v1/admin/participants/:id/reinstate",
      ID,
    ],
    [
      "GET",
      "/v1/admin/exports/participants?campaignId=1",
      "exports.download",
      "/v1/admin/exports/participants",
      null,
    ],
    ["GET", "/v1/admin/exports/custom", "exports.download", "/v1/admin/exports/custom", null],
  ])("%s %s -> %s", (method, url, action, path, targetId) => {
    expect(describeAdminRequest(method, url)).toEqual({ action, path, targetId });
  });

  it.each([
    ["GET", "/v1/admin/campaigns"],
    ["GET", `/v1/admin/campaigns/${ID}`],
    ["GET", "/v1/admin/exports/history"],
    ["GET", "/v1/admin/exports/summary"],
    ["GET", "/v1/admin/exports/schedule"],
    ["GET", "/v1/admin/audit-logs"],
    ["OPTIONS", "/v1/admin/campaigns"],
    ["POST", "/v1/auth/phone"],
  ])("%s %s is not logged", (method, url) => {
    expect(describeAdminRequest(method, url)).toBeNull();
  });
});

describe("GET /v1/admin/audit-logs", () => {
  const list = (cookie: string, query = "") =>
    testApp().get(`/v1/admin/audit-logs${query}`).set("Cookie", cookie);

  async function team() {
    const root = await createAdmin({ email: "root@example.com", role: "super_admin" });
    const admin = await createAdmin({ email: "admin@example.com", role: "admin" });
    const rootCookie = await adminCookie("root@example.com");
    const adminCookieValue = await adminCookie("admin@example.com");
    await saveOtp(adminCookieValue).expect(200);
    await logged({ action: "otp.update" });
    return { root, admin, rootCookie, adminCookie: adminCookieValue };
  }

  it("shows a super admin everyone's entries, newest first, without internals", async () => {
    const { rootCookie } = await team();
    const res = await list(rootCookie).expect(200);

    expect(res.body.meta).toEqual({ page: 1, limit: 50, total: 3 });
    expect(res.body.data.map((e: { action: string }) => e.action)).toEqual([
      "otp.update",
      "auth.login",
      "auth.login",
    ]);
    expect(res.body.data[0]).toEqual({
      id: expect.any(String),
      at: expect.any(String),
      admin: { id: expect.any(String), email: "admin@example.com", name: "Admin User" },
      action: "otp.update",
      outcome: "success",
      method: "PUT",
      path: "/v1/admin/otp",
      status: 200,
      targetId: null,
      reason: null,
      ip: expect.any(String),
      userAgent: expect.any(String),
    });
    expect(res.headers["cache-control"]).toMatch(/no-store/);
  });

  it("filters by person, action and outcome, and pages", async () => {
    const { rootCookie, admin } = await team();

    const byPerson = await list(rootCookie, `?adminId=${admin._id.toString()}`).expect(200);
    expect(byPerson.body.meta.total).toBe(2);
    const byAction = await list(rootCookie, "?action=otp.update").expect(200);
    expect(byAction.body.meta.total).toBe(1);
    const failures = await list(rootCookie, "?outcome=failure").expect(200);
    expect(failures.body.meta.total).toBe(0);
    const paged = await list(rootCookie, "?limit=1&page=2").expect(200);
    expect(paged.body.data).toHaveLength(1);
    expect(paged.body.meta).toEqual({ page: 2, limit: 1, total: 3 });
    const nobody = await list(rootCookie, "?adminId=not-an-id").expect(200);
    expect(nobody.body.meta.total).toBe(0);
  });

  it("shows anyone else only their own entries, whatever they ask for", async () => {
    const { adminCookie: cookie, root } = await team();
    const own = await list(cookie).expect(200);
    expect(own.body.meta.total).toBe(2);

    const peek = await list(cookie, `?adminId=${root._id.toString()}`).expect(200);
    expect(peek.body.meta.total).toBe(2);
    expect(
      peek.body.data.every(
        (e: { admin: { email: string } }) => e.admin.email === "admin@example.com",
      ),
    ).toBe(true);
  });

  it("filters by area: every action that starts with it, and nothing else", async () => {
    const { rootCookie } = await team();
    const all = await list(rootCookie).expect(200);
    const auth = await list(rootCookie, "?area=auth").expect(200);
    expect(auth.body.meta.total).toBeGreaterThan(0);
    expect(auth.body.data.every((e: { action: string }) => e.action.startsWith("auth."))).toBe(
      true,
    );
    const rest = all.body.data.filter((e: { action: string }) => !e.action.startsWith("auth."));
    expect(auth.body.meta.total + rest.length).toBe(all.body.meta.total);
    expect((await list(rootCookie, "?area=aut").expect(200)).body.meta.total).toBe(0);
    await list(rootCookie, "?area=.*").expect(400);
    await list(rootCookie, "?area=Auth").expect(400);
  });

  it("rejects unknown filters, needs a session, and cannot be written to", async () => {
    const { rootCookie } = await team();
    await list(rootCookie, "?limit=1000").expect(400);
    await list(rootCookie, "?drop=1").expect(400);
    await testApp().get("/v1/admin/audit-logs").expect(401);
    await testApp().post("/v1/admin/audit-logs").set("Cookie", rootCookie).send({}).expect(404);
    await testApp().delete("/v1/admin/audit-logs").set("Cookie", rootCookie).expect(404);
  });
});
