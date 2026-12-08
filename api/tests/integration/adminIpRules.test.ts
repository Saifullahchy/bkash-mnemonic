import { describe, expect, it } from "vitest";
import { parseIpRange, rangeContains } from "../../src/core/utils/network.js";
import { AuditLogModel } from "../../src/modules/admin/audit/auditLog.model.js";
import {
  AdminIpRuleModel,
  AdminSecuritySettingsModel,
} from "../../src/modules/admin/security/ipRule.model.js";
import { ADMIN_PASSWORD, createAdmin } from "../helpers/admin.js";
import { testApp } from "../helpers/testApp.js";

const BOSS = "boss@example.com";
const OFFICE = "203.0.113.7";
const HOME = "198.51.100.20";
const RULES = "/v1/admin/security/ip-rules";
const ALLOWLIST = "/v1/admin/security/allowlist";
/** A fresh API instance (its own rule cache), trusting X-Forwarded-For. */
const app = () => testApp({ trustProxy: 1 });

async function signIn(ip: string, email = BOSS): Promise<string> {
  const res = await app()
    .post("/v1/admin/auth/login")
    .set("X-Forwarded-For", ip)
    .send({ email, password: ADMIN_PASSWORD })
    .expect(200);
  return (res.headers["set-cookie"] as unknown as string[])
    .find((c) => c.startsWith("of_admin="))!
    .split(";")[0]!;
}

async function boss(ip = OFFICE) {
  await createAdmin({ email: BOSS, role: "super_admin" });
  const cookie = await signIn(ip);
  const call = (method: "get" | "post" | "put" | "delete", url: string) =>
    app()[method](url).set("Cookie", cookie).set("X-Forwarded-For", ip);
  const add = (kind: "allow" | "block", range: string, note = "") =>
    call("post", RULES).send({ kind, range, note });
  return { cookie, call, add };
}

describe("parseIpRange", () => {
  it("reads single addresses and ranges, and writes them one way", () => {
    expect(parseIpRange("203.0.113.7")?.text).toBe("203.0.113.7");
    expect(parseIpRange(" 203.0.113.77/24 ")?.text).toBe("203.0.113.0/24");
    expect(parseIpRange("::ffff:203.0.113.7")?.text).toBe("203.0.113.7");
    expect(parseIpRange("2001:DB8:1:2:3:4:5:6/48")?.text).toBe("2001:db8:1:0:0:0:0:0/48");
    expect(parseIpRange("0.0.0.0/0")?.text).toBe("0.0.0.0/0");
  });

  it("rejects what is not an address or range", () => {
    for (const bad of [
      "",
      "office",
      "203.0.113",
      "203.0.113.7/33",
      "1.2.3.4/",
      "1.2.3.4/8/8",
      "::/129",
      "1.2.3.4/-1",
    ]) {
      expect(parseIpRange(bad), bad).toBeNull();
    }
  });

  it("matches addresses inside the range only", () => {
    const office = parseIpRange("203.0.113.0/24")!;
    expect(rangeContains(office, "203.0.113.200")).toBe(true);
    expect(rangeContains(office, "::ffff:203.0.113.1")).toBe(true);
    expect(rangeContains(office, "203.0.114.1")).toBe(false);
    expect(rangeContains(office, "2001:db8::1")).toBe(false);
    expect(rangeContains(parseIpRange("2001:db8::/32")!, "2001:db8:ffff::1")).toBe(true);
    expect(rangeContains(parseIpRange("0.0.0.0/0")!, "8.8.8.8")).toBe(true);
    expect(rangeContains(office, "not-an-ip")).toBe(false);
  });
});

describe("who can manage IP rules", () => {
  it("super admins only", async () => {
    await createAdmin({ email: "a@example.com", role: "admin" });
    const cookie = await signIn(OFFICE, "a@example.com");
    const as = (m: "get" | "post", url: string) =>
      app()[m](url).set("Cookie", cookie).set("X-Forwarded-For", OFFICE);
    await as("get", RULES).expect(403);
    await as("post", RULES).send({ kind: "block", range: HOME }).expect(403);
    await app().get(RULES).expect(401);
  });
});

describe("blocked addresses", () => {
  it("are refused everywhere in the admin API, sign-in included, and logged once", async () => {
    const { add, cookie } = await boss();
    const res = await add("block", "198.51.100.0/24", "  Spam network ").expect(201);
    expect(res.body.data).toMatchObject({
      kind: "block",
      range: "198.51.100.0/24",
      note: "Spam network",
      createdByName: "Admin User",
    });

    const fresh = app();
    const login = await fresh
      .post("/v1/admin/auth/login")
      .set("X-Forwarded-For", HOME)
      .send({ email: BOSS, password: ADMIN_PASSWORD })
      .expect(403);
    expect(login.body.error.code).toBe("IP_BLOCKED");
    await fresh
      .get("/v1/admin/auth/me")
      .set("Cookie", cookie)
      .set("X-Forwarded-For", HOME)
      .expect(403);
    // Not blocked: other addresses, and the public API from the blocked one.
    await fresh
      .get("/v1/admin/auth/me")
      .set("Cookie", cookie)
      .set("X-Forwarded-For", OFFICE)
      .expect(200);
    await fresh.get("/v1/campaigns").set("X-Forwarded-For", HOME).expect(200);

    const logs = await AuditLogModel.find({ action: "security.ip_refused" }).lean().exec();
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      ip: HOME,
      reason: "IP_BLOCKED",
      outcome: "failure",
      adminId: null,
    });
  });

  it("cannot include the address you are on", async () => {
    const { add } = await boss();
    await add("block", OFFICE).expect(403);
    await add("block", "203.0.113.0/24").expect(403);
    await add("block", "0.0.0.0/0").expect(403);
    expect(await AdminIpRuleModel.countDocuments()).toBe(0);
  });

  it("stop being refused once the rule is removed", async () => {
    const { add, call } = await boss();
    const rule = await add("block", HOME).expect(201);
    await call("delete", `${RULES}/${rule.body.data.id as string}`).expect(200);
    await signIn(HOME);
  });
});

describe("the allowed list", () => {
  it("does nothing until it is switched on", async () => {
    const { add } = await boss();
    await add("allow", OFFICE).expect(201);
    await signIn(HOME);
  });

  it("cannot be switched on from an address that is not on it", async () => {
    const { add, call } = await boss();
    await call("put", ALLOWLIST).send({ enabled: true }).expect(409);
    await add("allow", HOME).expect(201);
    await call("put", ALLOWLIST).send({ enabled: true }).expect(409);
    expect(
      (await AdminSecuritySettingsModel.findOne().lean().exec())?.allowlistEnabled ?? false,
    ).toBe(false);
  });

  it("once on, only listed addresses reach the panel", async () => {
    const { add, call, cookie } = await boss();
    await add("allow", "203.0.113.0/24", "Office").expect(201);
    const on = await call("put", ALLOWLIST).send({ enabled: true }).expect(200);
    expect(on.body.data).toMatchObject({
      allowlistEnabled: true,
      yourIp: OFFICE,
      yourIpAllowed: true,
    });

    const fresh = app();
    const refused = await fresh
      .post("/v1/admin/auth/login")
      .set("X-Forwarded-For", HOME)
      .send({ email: BOSS, password: ADMIN_PASSWORD })
      .expect(403);
    expect(refused.body.error.code).toBe("IP_NOT_ALLOWED");
    await fresh
      .get("/v1/admin/auth/me")
      .set("Cookie", cookie)
      .set("X-Forwarded-For", OFFICE)
      .expect(200);
    await signIn("203.0.113.99");
  });

  it("the rule that lets you in cannot be removed while the list is on", async () => {
    const { add, call } = await boss();
    const mine = await add("allow", OFFICE).expect(201);
    const other = await add("allow", HOME).expect(201);
    await call("put", ALLOWLIST).send({ enabled: true }).expect(200);

    await call("delete", `${RULES}/${mine.body.data.id as string}`).expect(409);
    await call("delete", `${RULES}/${other.body.data.id as string}`).expect(200);
    // Covered twice: either rule may go, not both.
    const wide = await add("allow", "203.0.113.0/24").expect(201);
    await call("delete", `${RULES}/${mine.body.data.id as string}`).expect(200);
    await call("delete", `${RULES}/${wide.body.data.id as string}`).expect(409);

    await call("put", ALLOWLIST).send({ enabled: false }).expect(200);
    await call("delete", `${RULES}/${wide.body.data.id as string}`).expect(200);
  });

  it("a blocked address is refused even when it is also allowed", async () => {
    const { add, call } = await boss();
    await add("allow", "0.0.0.0/0").expect(201);
    await add("block", HOME).expect(201);
    await call("put", ALLOWLIST).send({ enabled: true }).expect(200);
    const res = await app()
      .post("/v1/admin/auth/login")
      .set("X-Forwarded-For", HOME)
      .send({ email: BOSS, password: ADMIN_PASSWORD })
      .expect(403);
    expect(res.body.error.code).toBe("IP_BLOCKED");
  });
});

describe("rules", () => {
  it("lists rules with the caller's own address", async () => {
    const { add, call } = await boss();
    await add("allow", OFFICE, "Office");
    await add("block", HOME);
    const res = await call("get", RULES).expect(200);
    expect(res.body.data).toMatchObject({
      allowlistEnabled: false,
      yourIp: OFFICE,
      yourIpAllowed: true,
    });
    expect(
      res.body.data.rules.map((r: { kind: string; range: string }) => [r.kind, r.range]),
    ).toEqual([
      ["allow", OFFICE],
      ["block", HOME],
    ]);
  });

  it("refuses duplicates, junk and unknown rules", async () => {
    const { add, call } = await boss();
    await add("block", "198.51.100.5/24").expect(201);
    await add("block", "198.51.100.0/24").expect(409);
    await add("block", "the office").expect(400);
    await add("block", "").expect(400);
    await call("post", RULES).send({ kind: "deny", range: HOME }).expect(400);
    await call("delete", `${RULES}/${"a".repeat(24)}`).expect(404);
    await call("delete", `${RULES}/nope`).expect(404);
    await call("put", ALLOWLIST).send({ enabled: "yes" }).expect(400);
  });

  it("records every change in the audit log", async () => {
    const { add, call } = await boss();
    const rule = await add("allow", OFFICE);
    await call("put", ALLOWLIST).send({ enabled: true });
    await call("put", ALLOWLIST).send({ enabled: false });
    await call("delete", `${RULES}/${rule.body.data.id as string}`);
    await expect
      .poll(async () =>
        (
          await AuditLogModel.find({ action: /^security\./ })
            .lean()
            .exec()
        )
          .map((l) => l.action)
          .sort(),
      )
      .toEqual([
        "security.allowlist.update",
        "security.allowlist.update",
        "security.ip-rules.create",
        "security.ip-rules.delete",
      ]);
  });
});
