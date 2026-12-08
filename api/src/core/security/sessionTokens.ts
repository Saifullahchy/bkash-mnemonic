import { jwtVerify, SignJWT, errors as joseErrors } from "jose";

export interface SessionClaims {
  /** Subject: participant id or admin id. */
  subjectId: string;
  /**
   * The account's session version when the token was issued (admin tokens). 0 for
   * tokens issued without one, which matches an account that was never signed out.
   */
  version: number;
  /** Network the session was started from (admin tokens); null when not recorded. */
  network: string | null;
  /** "Keep me signed in" was ticked when the session started. */
  remember: boolean;
}

/** Extra facts stamped into an admin session token. */
export interface SessionStamp {
  network?: string;
  remember?: boolean;
}

/** Participant session (offer site). */
export interface ParticipantSession {
  participantId: string;
}

const ISSUER = "offer-finder-api";
const ALGORITHM = "HS256";

export const AUDIENCES = {
  participant: "offer-finder-participant",
  admin: "offer-finder-admin",
} as const;

/**
 * Stateless sessions: a short JWT (subject = user id) carried in an httpOnly
 * cookie. Participant and admin tokens use different secrets AND audiences, so
 * neither can ever be replayed as the other.
 */
export class SessionTokens {
  private readonly key: Uint8Array;

  constructor(
    secret: string,
    private readonly ttlSeconds: number,
    private readonly audience: string = AUDIENCES.participant,
  ) {
    this.key = new TextEncoder().encode(secret);
  }

  get maxAgeMs(): number {
    return this.ttlSeconds * 1000;
  }

  /** Participant-flavoured helpers (kept for readability at call sites). */
  sign(session: ParticipantSession): Promise<string> {
    return this.signSubject(session.participantId);
  }

  async verify(token: string | undefined): Promise<ParticipantSession | null> {
    const claims = await this.verifySubject(token);
    return claims ? { participantId: claims.subjectId } : null;
  }

  signSubject(
    subjectId: string,
    ttlSeconds = this.ttlSeconds,
    version = 0,
    stamp: SessionStamp = {},
  ): Promise<string> {
    return new SignJWT({
      ...(version > 0 ? { ver: version } : {}),
      ...(stamp.network ? { net: stamp.network } : {}),
      ...(stamp.remember ? { rem: true } : {}),
    })
      .setProtectedHeader({ alg: ALGORITHM })
      .setSubject(subjectId)
      .setIssuer(ISSUER)
      .setAudience(this.audience)
      .setIssuedAt()
      .setExpirationTime(`${ttlSeconds}s`)
      .sign(this.key);
  }

  /** Returns the claims, or null for a missing/expired/tampered/foreign token. */
  async verifySubject(token: string | undefined): Promise<SessionClaims | null> {
    if (!token) return null;
    try {
      const { payload } = await jwtVerify(token, this.key, {
        issuer: ISSUER,
        audience: this.audience,
        algorithms: [ALGORITHM],
      });
      if (!payload.sub) return null;
      const version = typeof payload.ver === "number" ? payload.ver : 0;
      return {
        subjectId: payload.sub,
        version,
        network: typeof payload.net === "string" ? payload.net : null,
        remember: payload.rem === true,
      };
    } catch (error) {
      if (error instanceof joseErrors.JOSEError) return null;
      throw error;
    }
  }
}
