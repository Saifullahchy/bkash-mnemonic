import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { logger } from "../../config/logger.js";
import { AppError } from "../../core/errors/AppError.js";
import type { SmsSender } from "../../core/sms/smsSender.js";
import type { Clock } from "../../core/utils/clock.js";
import {
  DEFAULT_OTP_LANGUAGE,
  DEFAULT_OTP_MESSAGES,
  OTP_PLACEHOLDER,
  OtpCodeModel,
  OtpSettingsModel,
  type OtpCodeRecord,
  type OtpLanguage,
  type OtpSettingsRecord,
} from "./otp.model.js";

export const OTP_LENGTH = 6;

export interface OtpConfig {
  /** Keys the code hashes, so a database leak alone does not reveal codes. */
  secret: string;
  ttlSeconds: number;
  resendSeconds: number;
  maxAttempts: number;
}

/** What the login form needs to show its countdowns. */
export interface OtpChallenge {
  expiresInSeconds: number;
  resendInSeconds: number;
}

export interface OtpMessagesDto {
  /** The language login SMS are sent in, chosen in the admin panel. */
  language: OtpLanguage;
  /** The texts in use: the admin's own, or the built-in one where none was saved. */
  messages: { en: string; bn: string };
  defaults: { en: string; bn: string };
}

/** A code was sent to this number moments ago; `details.retryAfterSeconds` says how long to wait. */
export class OtpResendWaitError extends AppError {
  constructor(retryAfterSeconds: number) {
    super("Please wait before asking for another code", 429, "OTP_RESEND_WAIT", {
      retryAfterSeconds,
    });
  }
}

/** No usable code for this number: never sent, expired, or used up by wrong guesses. */
export class OtpExpiredError extends AppError {
  constructor() {
    super("This code has expired. Ask for a new one.", 400, "OTP_EXPIRED");
  }
}

export class OtpInvalidError extends AppError {
  constructor(attemptsLeft: number) {
    super("That code is not right", 400, "OTP_INVALID", { attemptsLeft });
  }
}

export class SmsUnavailableError extends AppError {
  constructor() {
    super("We couldn't send the code right now. Please try again.", 503, "SMS_SEND_FAILED");
  }
}

const settingsOf = () => OtpSettingsModel.findOne({ key: "otp" }).lean<OtpSettingsRecord>().exec();

/**
 * One-time login codes by SMS: `request` sends a code, `verify` checks it once.
 * A number has one live code at a time; a resend replaces it.
 */
export class OtpService {
  constructor(
    private readonly sms: SmsSender,
    private readonly clock: Clock,
    private readonly config: OtpConfig,
  ) {}

  async request(phone: string): Promise<OtpChallenge> {
    const now = this.clock.now();
    const existing = await OtpCodeModel.findOne({ phone }).lean<OtpCodeRecord>().exec();
    if (existing) {
      const waitMs =
        existing.lastSentAt.getTime() + this.config.resendSeconds * 1000 - now.getTime();
      if (waitMs > 0) throw new OtpResendWaitError(Math.ceil(waitMs / 1000));
    }

    const code = String(randomInt(0, 10 ** OTP_LENGTH)).padStart(OTP_LENGTH, "0");
    await OtpCodeModel.updateOne(
      { phone },
      {
        $set: {
          codeHash: this.hash(phone, code),
          expiresAt: new Date(now.getTime() + this.config.ttlSeconds * 1000),
          attempts: 0,
          lastSentAt: now,
        },
      },
      { upsert: true },
    ).exec();

    const { messages, language } = await this.getMessages();
    try {
      await this.sms.send(phone, messages[language].replaceAll(OTP_PLACEHOLDER, code));
    } catch (error) {
      // Nothing arrived, so don't make the visitor wait out the resend timer.
      await OtpCodeModel.deleteOne({ phone }).exec();
      logger.error({ err: error, phone }, "OTP SMS could not be sent");
      throw new SmsUnavailableError();
    }
    return { expiresInSeconds: this.config.ttlSeconds, resendInSeconds: this.config.resendSeconds };
  }

  /** Resolves when the code is right (and uses it up); throws OtpExpiredError / OtpInvalidError. */
  async verify(phone: string, code: string): Promise<void> {
    const now = this.clock.now();
    // Counting the guess and reading the code is one atomic step, so parallel guesses
    // can't get more tries than the limit.
    const record = await OtpCodeModel.findOneAndUpdate(
      { phone, expiresAt: { $gt: now }, attempts: { $lt: this.config.maxAttempts } },
      { $inc: { attempts: 1 } },
      { returnDocument: "after" },
    )
      .lean<OtpCodeRecord>()
      .exec();
    if (!record) throw new OtpExpiredError();

    const expected = Buffer.from(record.codeHash, "hex");
    const given = Buffer.from(this.hash(phone, code), "hex");
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
      throw new OtpInvalidError(Math.max(0, this.config.maxAttempts - record.attempts));
    }
    await OtpCodeModel.deleteOne({ _id: record._id }).exec();
  }

  async getMessages(): Promise<OtpMessagesDto> {
    const saved = await settingsOf();
    return {
      language: saved?.language ?? DEFAULT_OTP_LANGUAGE,
      messages: {
        en: saved?.messageEn || DEFAULT_OTP_MESSAGES.en,
        bn: saved?.messageBn || DEFAULT_OTP_MESSAGES.bn,
      },
      defaults: { ...DEFAULT_OTP_MESSAGES },
    };
  }

  /** Saving the built-in text (or nothing) stores "", so later changes to the built-in one apply. */
  async saveMessages(input: {
    en: string;
    bn: string;
    language: OtpLanguage;
  }): Promise<OtpMessagesDto> {
    const stored = (text: string, fallback: string) => (text === fallback ? "" : text);
    await OtpSettingsModel.updateOne(
      { key: "otp" },
      {
        $set: {
          language: input.language,
          messageEn: stored(input.en.trim(), DEFAULT_OTP_MESSAGES.en),
          messageBn: stored(input.bn.trim(), DEFAULT_OTP_MESSAGES.bn),
        },
      },
      { upsert: true, runValidators: true },
    ).exec();
    return this.getMessages();
  }

  private hash(phone: string, code: string): string {
    return createHmac("sha256", this.config.secret).update(`${phone}:${code}`).digest("hex");
  }
}
