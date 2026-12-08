import { Schema, model, type Types } from "mongoose";

/** The login code last sent to a phone number (one per number; a resend replaces it). */
export interface OtpCode {
  phone: string;
  /** HMAC of the code; the code itself is never stored. */
  codeHash: string;
  expiresAt: Date;
  /** Wrong guesses so far; at the limit the code stops working. */
  attempts: number;
  lastSentAt: Date;
}

export type OtpCodeRecord = OtpCode & { _id: Types.ObjectId };

const otpCodeSchema = new Schema<OtpCode>(
  {
    phone: { type: String, required: true, match: /^01[3-9]\d{8}$/ },
    codeHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    attempts: { type: Number, default: 0 },
    lastSentAt: { type: Date, required: true },
  },
  { timestamps: true },
);

otpCodeSchema.index({ phone: 1 }, { unique: true });
// Housekeeping only (expiry itself is checked against `expiresAt`): drop codes a day after
// they were last written, so the collection never grows with abandoned logins.
otpCodeSchema.index({ updatedAt: 1 }, { expireAfterSeconds: 24 * 60 * 60 });

export const OtpCodeModel = model<OtpCode>("OtpCode", otpCodeSchema);

/** Where the code goes in a message template. */
export const OTP_PLACEHOLDER = "{OTP}";
export const OTP_MESSAGE_MAX_LENGTH = 320;

export const DEFAULT_OTP_MESSAGES = {
  en: "Welcome to Share to Win! Your verification code is {OTP}. You're just one step away from getting started. Keep this code safe and enjoy the experience!",
  bn: "Share to Win-এ আপনাকে স্বাগতম! আপনার OTP কোড: {OTP}। কোডটি ব্যবহার করে ভেরিফিকেশন সম্পন্ন করুন। নিরাপত্তার জন্য কোডটি কারও সাথে শেয়ার করবেন না।",
} as const;

export const OTP_LANGUAGES = ["en", "bn"] as const;
export type OtpLanguage = (typeof OTP_LANGUAGES)[number];
/** English until an admin picks: it is billed as one SMS, Bangla as three. */
export const DEFAULT_OTP_LANGUAGE: OtpLanguage = "en";

/**
 * Admin-editable login SMS (one document): which language is sent, and the text in
 * each. An empty text means "use the built-in one" (DEFAULT_OTP_MESSAGES).
 */
export interface OtpSettings {
  key: "otp";
  /** The one language every login SMS is sent in (not the visitor's site language). */
  language: OtpLanguage;
  messageEn: string;
  messageBn: string;
}

export type OtpSettingsRecord = OtpSettings & { _id: Types.ObjectId; updatedAt?: Date };

const otpSettingsSchema = new Schema<OtpSettings>(
  {
    key: { type: String, enum: ["otp"], required: true, default: "otp" },
    language: { type: String, enum: OTP_LANGUAGES, default: DEFAULT_OTP_LANGUAGE },
    messageEn: { type: String, default: "", trim: true, maxlength: OTP_MESSAGE_MAX_LENGTH },
    messageBn: { type: String, default: "", trim: true, maxlength: OTP_MESSAGE_MAX_LENGTH },
  },
  { timestamps: true },
);

otpSettingsSchema.index({ key: 1 }, { unique: true });

export const OtpSettingsModel = model<OtpSettings>("OtpSettings", otpSettingsSchema);
