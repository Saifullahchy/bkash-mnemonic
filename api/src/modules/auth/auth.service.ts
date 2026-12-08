import { NotFoundError } from "../../core/errors/AppError.js";
import { DEFAULT_LOCALE, type Locale } from "../../core/i18n/locale.js";
import type { Clock } from "../../core/utils/clock.js";
import type { SessionTokens } from "../../core/security/sessionTokens.js";
import type { ActivityService } from "../activity/activity.service.js";
import type { OtpChallenge, OtpService } from "../otp/otp.service.js";
import type { ParticipantRecord } from "../participant/participant.model.js";
import type { ParticipantRepository } from "../participant/participant.repository.js";

export interface ParticipantDto {
  id: string;
  phone: string;
}

export interface LoginResult {
  participant: ParticipantDto;
  sessionToken: string;
}

const toParticipantDto = (p: ParticipantRecord): ParticipantDto => ({
  id: p._id.toString(),
  phone: p.phone,
});

/** Step 1 answer when a code was sent instead of logging in. */
export interface OtpPending {
  otp: OtpChallenge;
}

type Binding = { visitorId?: string; deviceHash?: string };

/**
 * Phone-number login. Without OTP (`otp` is null) the number alone logs in. With OTP,
 * `loginWithPhone` only sends the code and `verifyOtp` starts the session — both end in
 * the same `startSession`, so the session cookie and the web client's handling are the
 * same either way.
 */
export class AuthService {
  constructor(
    private readonly participants: ParticipantRepository,
    private readonly tokens: SessionTokens,
    private readonly clock: Clock,
    private readonly activity: ActivityService,
    private readonly otp: OtpService | null = null,
  ) {}

  /**
   * `binding` ties this browser + device to the participant, so their own
   * opens of their own links are recognised as self-opens later.
   * `locale` picks the language of the SMS.
   */
  async loginWithPhone(
    phone: string,
    binding: Binding = {},
    locale: Locale = DEFAULT_LOCALE,
  ): Promise<LoginResult | OtpPending> {
    if (this.otp) return { otp: await this.otp.request(phone, locale) };
    return this.logIn(phone, binding, false);
  }

  /** Step 2 with OTP on: the right code logs the number in and marks it verified. */
  async verifyOtp(phone: string, code: string, binding: Binding = {}): Promise<LoginResult> {
    if (!this.otp) throw new NotFoundError("Code login");
    await this.otp.verify(phone, code);
    return this.logIn(phone, binding, true);
  }

  private async logIn(phone: string, binding: Binding, verified: boolean): Promise<LoginResult> {
    const now = this.clock.now();
    const participant = await this.participants.upsertOnLogin(phone, now, binding, verified);
    if (participant.firstLoginAt.getTime() === now.getTime()) {
      await this.activity.record("participant_joined", {
        kind: "participant",
        id: participant._id,
        label: participant.phone,
      });
    }
    return this.startSession(participant);
  }

  /** The logged-in participant, or null if the session points to nobody. */
  async getSessionParticipant(participantId: string): Promise<ParticipantDto | null> {
    const participant = await this.participants.findById(participantId);
    return participant ? toParticipantDto(participant) : null;
  }

  private async startSession(participant: ParticipantRecord): Promise<LoginResult> {
    const sessionToken = await this.tokens.sign({ participantId: participant._id.toString() });
    return { participant: toParticipantDto(participant), sessionToken };
  }
}
