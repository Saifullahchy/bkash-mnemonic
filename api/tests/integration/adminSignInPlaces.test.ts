import { describe, expect, it } from "vitest";
import { totpCode, totpStepAt } from "../../src/core/security/totp.js";
import { networkKey, normalizeIp } from "../../src/core/utils/network.js";
import { AuditLogModel } from "../../src/modules/admin/audit/auditLog.model.js";
import { AdminSignInModel } from "../../src/modules/admin/signIns/signIn.model.js";
import { ADMIN_PASSWORD, createAdmin } from "../helpers/admin.js";
import { NOW } from "../helpers/factories.js";
import { testApp } from "../helpers/testApp.js";

type App = ReturnType<typeof testApp>;
const EMAIL = "admin@example.com";
const HOME = "203.0.113.7";
const CAFE = "198.51.100.20";
/** Trusts X-Forwarded-For, so each request can say where it comes from. */
const app = (options: Parameters<typeof testApp>[0] = {}) =>
  testApp({ trustProxy: 1, ...(options as object) });
const later = (seconds: number) => new Date(NOW.getTime() + seconds * 1000);

function cookieFrom(res: { headers: Record<string, unknown> }, name: string): string | undefined {
  const cookies = (res.headers["set-cookie"] as string[] | undefined) ?? [];
  return cookies.find((c) => c.startsWith(`${name}=`) && !c.startsWith(`${name}=;`))?.split(";")[0];
}

async function signInFrom(ip: string, a: App = app(), email = EMAIL): Promise<string> {
  const res = await a
    .post("/v1/admin/auth/login")
    .set("X-Forwarded-For", ip)
    .send({ email, password: ADMIN_PASSWORD })
    .expect(200);
  const cookie = cookieFrom(res, "of_admin");
  if (!cookie) throw new Error("No admin cookie set");
  return cookie;
}

const me = (cookie: string, ip: string, a: App = app()) =>
  a.get("/v1/admin/auth/me").set("Cookie", cookie).set("X-Forwarded-For", ip);

describe("networkKey", () => {
  it("is the address itself for IPv4, also when seen through an IPv6 socket", () => {
    expect(networkKey("203.0.113.7")).toBe("203.0.113.7");
    expect(networkKey("::ffff:203.0.113.7")).toBe("203.0.113.7");
    expect(normalizeIp(" ::FFFF:203.0.113.7 ")).toBe("203.0.113.7");
  });

  it("is the /64 for IPv6, however the address is written", () => {
    const key = "2001:db8:1:2::/64";
    expect(networkKey("2001:db8:1:2:aaaa:bbbb:cccc:dddd")).toBe(key);
    expect(networkKey("2001:0db8:0001:0002::1")).toBe(key);
    expect(networkKey("2001:DB8:1:2:1::")).toBe(key);
    expect(networkKey("2001:db8:1:3::1")).not.toBe(key);
    expect(networkKey("::1")).toBe("0:0:0:0::/64");
  });

  it("is empty for anything that is not an address", () => {
    expect(networkKey("")).toBe("");
    expect(networkKey("unknown")).toBe("");
  });
});

describe("where an admin has signed in from", () => {
  it("remembers each network once and counts sign-ins", async () => {
    await createAdmin();
    await signInFrom(HOME);
    await signInFrom(HOME, app({ now: later(60) }));
    const cookie = await signInFrom(CAFE, app({ now: later(120) }));

    const res = await app()
      .get("/v1/admin/auth/sign-ins")
      .set("Cookie", cookie)
      .set("X-Forwarded-For", CAFE)
      .expect(200);
    expect(res.body.data).toEqual([
      {
        ip: CAFE,
        userAgent: "",
        firstSeenAt: later(120).toISOString(),
        lastSeenAt: later(120).toISOString(),
        count: 1,
        current: true,
      },
      {
        ip: HOME,
        userAgent: "",
        firstSeenAt: NOW.toISOString(),
        lastSeenAt: later(60).toISOString(),
        count: 2,
        current: false,
      },
    ]);
    expect(res.headers["cache-control"]).toMatch(/no-store/);
  });

  it("logs a sign-in from a new network, but not the very first sign-in or a repeat", async () => {
    await createAdmin();
    const newIp = () => AuditLogModel.countDocuments({ action: "auth.new_ip" }).exec();
    await signInFrom(HOME);
    expect(await newIp()).toBe(0);
    await signInFrom(HOME);
    expect(await newIp()).toBe(0);
    await signInFrom(CAFE);
    expect(await newIp()).toBe(1);
    await signInFrom(CAFE);
    expect(await newIp()).toBe(1);

    const log = await AuditLogModel.findOne({ action: "auth.new_ip" }).lean().exec();
    expect(log).toMatchObject({ adminEmail: EMAIL, ip: CAFE, outcome: "success" });
  });

  it("treats the same IPv6 /64 as one place", async () => {
    await createAdmin();
    await signInFrom("2001:db8:1:2::1");
    await signInFrom("2001:db8:1:2:aaaa:bbbb:cccc:dddd");
    expect(await AdminSignInModel.countDocuments()).toBe(1);
    expect(await AuditLogModel.countDocuments({ action: "auth.new_ip" })).toBe(0);
  });

  it("keeps each admin's places apart; only a super admin reads another's", async () => {
    const other = await createAdmin();
    await createAdmin({ email: "boss@example.com", role: "super_admin" });
    await signInFrom(HOME);
    const boss = await signInFrom(CAFE, app(), "boss@example.com");
    const mine = await signInFrom(HOME);

    const own = await app()
      .get("/v1/admin/auth/sign-ins")
      .set("Cookie", boss)
      .set("X-Forwarded-For", CAFE)
      .expect(200);
    expect(own.body.data.map((p: { ip: string }) => p.ip)).toEqual([CAFE]);

    const theirs = await app()
      .get(`/v1/admin/team/${other.id}/sign-ins`)
      .set("Cookie", boss)
      .set("X-Forwarded-For", CAFE)
      .expect(200);
    expect(theirs.body.data).toMatchObject([{ ip: HOME, count: 2, current: false }]);

    await app()
      .get(`/v1/admin/team/${other.id}/sign-ins`)
      .set("Cookie", mine)
      .set("X-Forwarded-For", HOME)
      .expect(403);
    await app().get("/v1/admin/auth/sign-ins").expect(401);
  });
});

describe("a session used from another network", () => {
  it("keeps working from the network it was started on", async () => {
    await createAdmin();
    const cookie = await signInFrom(HOME);
    await me(cookie, HOME).expect(200);
    await me(cookie, HOME).expect(200);
  });

  it("is refused elsewhere; without an authenticator the admin signs in again", async () => {
    await createAdmin();
    const cookie = await signInFrom(HOME);
    const res = await me(cookie, CAFE).expect(401);
    expect(res.body.error).toMatchObject({ code: "NETWORK_CHANGED", details: { twoFactor: null } });
    expect(cookieFrom(res, "of_admin_2fa")).toBeUndefined();
    // Still good at home: moving the cookie does not end the real owner's session.
    await me(cookie, HOME).expect(200);
    await app()
      .get("/v1/admin/dashboard")
      .set("Cookie", cookie)
      .set("X-Forwarded-For", CAFE)
      .expect(401);
  });

  it("is carried over by an authenticator code, without the password", async () => {
    await createAdmin();
    // Set the authenticator up at home.
    const setupApp = app({ admin2faRequired: true });
    const first = await setupApp
      .post("/v1/admin/auth/login")
      .set("X-Forwarded-For", HOME)
      .send({ email: EMAIL, password: ADMIN_PASSWORD, remember: true });
    const challenge = cookieFrom(first, "of_admin_2fa")!;
    const setup = await setupApp
      .post("/v1/admin/auth/2fa/setup")
      .set("Cookie", challenge)
      .set("X-Forwarded-For", HOME);
    const secret = setup.body.data.secret as string;
    const enabled = await setupApp
      .post("/v1/admin/auth/2fa/enable")
      .set("Cookie", challenge)
      .set("X-Forwarded-For", HOME)
      .send({ code: totpCode(secret, totpStepAt(NOW)) })
      .expect(200);
    const session = cookieFrom(enabled, "of_admin")!;

    // The laptop moves to the café.
    const cafe = app({ now: later(60) });
    const refused = await me(session, CAFE, cafe).expect(401);
    expect(refused.body.error.details).toEqual({ twoFactor: "code" });
    const recheck = cookieFrom(refused, "of_admin_2fa")!;
    expect(recheck).toBeDefined();

    await cafe
      .post("/v1/admin/auth/2fa/verify")
      .set("Cookie", recheck)
      .set("X-Forwarded-For", CAFE)
      .send({ code: "000000" })
      .expect(401);
    const verified = await cafe
      .post("/v1/admin/auth/2fa/verify")
      .set("Cookie", recheck)
      .set("X-Forwarded-For", CAFE)
      .send({ code: totpCode(secret, totpStepAt(later(60))) })
      .expect(200);
    const moved = cookieFrom(verified, "of_admin")!;
    // "Keep me signed in" from the original sign-in is kept.
    expect((verified.headers["set-cookie"] as unknown as string[]).join(";")).toMatch(
      /Max-Age=604800/,
    );
    await me(moved, CAFE, cafe).expect(200);
    await me(moved, HOME, cafe).expect(401);

    const actions = (await AuditLogModel.find().sort({ createdAt: 1, _id: 1 }).lean().exec()).map(
      (l) => l.action,
    );
    expect(actions).toContain("auth.ip_changed");
    expect(actions).toContain("auth.new_ip");
  });

  it("logs the move once, not once per request", async () => {
    await createAdmin();
    const a = app();
    const cookie = await signInFrom(HOME, a);
    await Promise.all([me(cookie, CAFE, a), me(cookie, CAFE, a), me(cookie, CAFE, a)]);
    const logs = await AuditLogModel.find({ action: "auth.ip_changed" }).lean().exec();
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      adminEmail: EMAIL,
      ip: CAFE,
      outcome: "failure",
      reason: `SESSION_STARTED_ON ${HOME}`,
    });
  });

  it("can be switched off", async () => {
    await createAdmin();
    const a = app({ adminIpRecheck: false });
    const cookie = await signInFrom(HOME, a);
    await me(cookie, CAFE, a).expect(200);
  });
});
