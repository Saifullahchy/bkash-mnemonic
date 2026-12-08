import { describe, expect, it } from "vitest";
import type { SmsSender } from "../../src/core/sms/smsSender.js";
import { OtpCodeModel } from "../../src/modules/otp/otp.model.js";
import { ParticipantModel } from "../../src/modules/participant/participant.model.js";
import { adminCookie, createAdmin } from "../helpers/admin.js";
import { NOW } from "../helpers/factories.js";
import { testApp } from "../helpers/testApp.js";

const PHONE = "01712345678";
const secondsFrom = (date: Date, seconds: number) => new Date(date.getTime() + seconds * 1000);

/** Collects what would have been sent, and can be told to fail like a provider outage. */
function fakeSms() {
  const sent: { phone: string; message: string }[] = [];
  const state = { fail: false };
  const sender: SmsSender = {
    send(phone, message) {
      if (state.fail) return Promise.reject(new Error("provider down"));
      sent.push({ phone, message });
      return Promise.resolve();
    },
  };
  const lastCode = () => /\d{6}/.exec(sent.at(-1)?.message ?? "")?.[0] ?? "";
  return { sent, state, sender, lastCode };
}

const otpApp = (sms: ReturnType<typeof fakeSms>, now: Date = NOW) =>
  testApp({ now, otpEnabled: true, smsSender: sms.sender });

describe("login by SMS code (OTP on)", () => {
  it("sends a code instead of logging in", async () => {
    const sms = fakeSms();
    const res = await otpApp(sms).post("/v1/auth/phone").send({ phone: "+880 1712-345678" });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      participant: null,
      otp: { expiresInSeconds: 300, resendInSeconds: 60 },
    });
    expect(
      (res.headers["set-cookie"] as unknown as string[] | undefined)?.join(";") ?? "",
    ).not.toMatch(/of_session=/);
    expect(sms.sent).toHaveLength(1);
    expect(sms.sent[0]!.phone).toBe(PHONE);
    expect(sms.sent[0]!.message).toMatch(
      /^Welcome to Share to Win! Your verification code is \d{6}\./,
    );
    expect(await ParticipantModel.countDocuments()).toBe(0);
  });

  it("never stores the code itself", async () => {
    const sms = fakeSms();
    await otpApp(sms).post("/v1/auth/phone").send({ phone: PHONE }).expect(200);
    const stored = await OtpCodeModel.findOne({ phone: PHONE }).lean();
    expect(JSON.stringify(stored)).not.toContain(sms.lastCode());
  });

  it("sends English by default, whatever language the site is in", async () => {
    const sms = fakeSms();
    await otpApp(sms).post("/v1/auth/phone?lang=bn").send({ phone: PHONE }).expect(200);
    expect(sms.sent[0]!.message).toMatch(/^Welcome to Share to Win!/);
  });

  it("sends Bangla once an admin picks it", async () => {
    await createAdmin();
    const cookie = await adminCookie();
    const sms = fakeSms();
    const current = await otpApp(sms).get("/v1/admin/otp").set("Cookie", cookie).expect(200);
    expect(current.body.data.language).toBe("en");

    const saved = await otpApp(sms)
      .put("/v1/admin/otp")
      .set("Cookie", cookie)
      .send({ ...current.body.data.messages, language: "bn" })
      .expect(200);
    expect(saved.body.data.language).toBe("bn");

    await otpApp(sms).post("/v1/auth/phone").send({ phone: PHONE }).expect(200);
    expect(sms.sent[0]!.message).toMatch(/আপনার OTP কোড: \d{6}।/);
  });

  it("logs in with the right code, marks the number verified, and uses the code up", async () => {
    const sms = fakeSms();
    await otpApp(sms).post("/v1/auth/phone").send({ phone: PHONE }).expect(200);

    const res = await otpApp(sms)
      .post("/v1/auth/phone/verify")
      .send({ phone: PHONE, code: sms.lastCode() })
      .expect(200);
    expect(res.body.data.participant).toEqual({ id: expect.any(String), phone: PHONE });
    expect((res.headers["set-cookie"] as unknown as string[]).join(";")).toMatch(/of_session=/);
    expect((await ParticipantModel.findOne({ phone: PHONE }).lean())?.phoneVerified).toBe(true);

    const again = await otpApp(sms)
      .post("/v1/auth/phone/verify")
      .send({ phone: PHONE, code: sms.lastCode() })
      .expect(400);
    expect(again.body.error.code).toBe("OTP_EXPIRED");
  });

  it("rejects a wrong code, says how many tries are left, and locks the code at the limit", async () => {
    const sms = fakeSms();
    await otpApp(sms).post("/v1/auth/phone").send({ phone: PHONE }).expect(200);
    const wrong = sms.lastCode() === "000000" ? "111111" : "000000";

    for (let left = 4; left >= 0; left--) {
      const res = await otpApp(sms)
        .post("/v1/auth/phone/verify")
        .send({ phone: PHONE, code: wrong })
        .expect(400);
      expect(res.body.error.code).toBe("OTP_INVALID");
      expect(res.body.error.details).toEqual({ attemptsLeft: left });
    }
    // Even the right code no longer works: a new one is needed.
    const locked = await otpApp(sms)
      .post("/v1/auth/phone/verify")
      .send({ phone: PHONE, code: sms.lastCode() })
      .expect(400);
    expect(locked.body.error.code).toBe("OTP_EXPIRED");
    expect(await ParticipantModel.countDocuments()).toBe(0);
  });

  it("rejects the code after it expires", async () => {
    const sms = fakeSms();
    await otpApp(sms).post("/v1/auth/phone").send({ phone: PHONE }).expect(200);
    const res = await otpApp(sms, secondsFrom(NOW, 301))
      .post("/v1/auth/phone/verify")
      .send({ phone: PHONE, code: sms.lastCode() })
      .expect(400);
    expect(res.body.error.code).toBe("OTP_EXPIRED");
  });

  it("makes the visitor wait before a resend, then replaces the old code", async () => {
    const sms = fakeSms();
    await otpApp(sms).post("/v1/auth/phone").send({ phone: PHONE }).expect(200);
    const first = sms.lastCode();

    const early = await otpApp(sms, secondsFrom(NOW, 20))
      .post("/v1/auth/phone")
      .send({ phone: PHONE })
      .expect(429);
    expect(early.body.error.code).toBe("OTP_RESEND_WAIT");
    expect(early.body.error.details).toEqual({ retryAfterSeconds: 40 });
    expect(sms.sent).toHaveLength(1);

    await otpApp(sms, secondsFrom(NOW, 61))
      .post("/v1/auth/phone")
      .send({ phone: PHONE })
      .expect(200);
    expect(sms.sent).toHaveLength(2);
    if (sms.lastCode() !== first) {
      const stale = await otpApp(sms, secondsFrom(NOW, 62))
        .post("/v1/auth/phone/verify")
        .send({ phone: PHONE, code: first })
        .expect(400);
      expect(stale.body.error.code).toBe("OTP_INVALID");
    }
  });

  it("answers 503 when the SMS can't be sent, and lets the visitor retry straight away", async () => {
    const sms = fakeSms();
    sms.state.fail = true;
    const res = await otpApp(sms).post("/v1/auth/phone").send({ phone: PHONE }).expect(503);
    expect(res.body.error.code).toBe("SMS_SEND_FAILED");

    sms.state.fail = false;
    await otpApp(sms).post("/v1/auth/phone").send({ phone: PHONE }).expect(200);
    expect(sms.sent).toHaveLength(1);
  });

  it.each([["12345"], ["1234567"], ["12a456"], [""]])("rejects malformed code %j", async (code) => {
    const res = await otpApp(fakeSms())
      .post("/v1/auth/phone/verify")
      .send({ phone: PHONE, code })
      .expect(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });
});

describe("OTP off", () => {
  it("has no code step: the verify route answers 404 and sends nothing", async () => {
    const sms = fakeSms();
    await testApp({ smsSender: sms.sender })
      .post("/v1/auth/phone/verify")
      .send({ phone: PHONE, code: "123456" })
      .expect(404);
    await testApp({ smsSender: sms.sender })
      .post("/v1/auth/phone")
      .send({ phone: PHONE })
      .expect(200);
    expect(sms.sent).toHaveLength(0);
  });
});

describe("admin OTP SMS texts", () => {
  it("needs an admin session", async () => {
    await testApp().get("/v1/admin/otp").expect(401);
  });

  it("shows the built-in texts until an admin saves their own, which the next SMS uses", async () => {
    await createAdmin();
    const cookie = await adminCookie();
    const sms = fakeSms();

    const initial = await otpApp(sms).get("/v1/admin/otp").set("Cookie", cookie).expect(200);
    expect(initial.body.data.enabled).toBe(true);
    expect(initial.body.data.messages).toEqual(initial.body.data.defaults);

    const saved = await otpApp(sms)
      .put("/v1/admin/otp")
      .set("Cookie", cookie)
      .send({
        en: "Code {OTP} for Share to Win",
        bn: initial.body.data.defaults.bn,
        language: "en",
      })
      .expect(200);
    expect(saved.body.data.messages.en).toBe("Code {OTP} for Share to Win");

    await otpApp(sms).post("/v1/auth/phone").send({ phone: PHONE }).expect(200);
    expect(sms.sent[0]!.message).toMatch(/^Code \d{6} for Share to Win$/);
  });

  it("refuses a text without {OTP}", async () => {
    await createAdmin();
    const cookie = await adminCookie();
    const res = await testApp()
      .put("/v1/admin/otp")
      .set("Cookie", cookie)
      .send({ en: "Your code is on its way", bn: "কোড: {OTP}", language: "en" })
      .expect(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("is read-only for support staff", async () => {
    await createAdmin({ email: "support@example.com", role: "support" });
    const cookie = await adminCookie("support@example.com");
    await testApp().get("/v1/admin/otp").set("Cookie", cookie).expect(200);
    await testApp()
      .put("/v1/admin/otp")
      .set("Cookie", cookie)
      .send({ en: "Code {OTP}", bn: "কোড {OTP}", language: "en" })
      .expect(403);
  });
});
