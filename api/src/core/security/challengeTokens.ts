import { jwtVerify, SignJWT, errors as joseErrors } from "jose";

const ISSUER = "offer-finder-api";
const ALGORITHM = "HS256";
const AUDIENCE = "offer-finder-admin-2fa";

export interface LoginChallenge {
  adminId: string;
  /** The account's session version when the password was accepted. */
  version: number;
  /** "Keep me signed in" as ticked on the password screen. */
  remember: boolean;
}

/**
 * Proof that the password step of an admin sign-in succeeded, valid for a few minutes.
 * It is not a session: its audience differs from the session token's, so it opens
 * nothing except the second step (enter a code, or set the authenticator up).
 */
export class ChallengeTokens {
  private readonly key: Uint8Array;

  constructor(
    secret: string,
    private readonly ttlSeconds: number,
  ) {
    this.key = new TextEncoder().encode(secret);
  }

  get maxAgeMs(): number {
    return this.ttlSeconds * 1000;
  }

  sign(challenge: LoginChallenge): Promise<string> {
    return new SignJWT({ ver: challenge.version, rem: challenge.remember })
      .setProtectedHeader({ alg: ALGORITHM })
      .setSubject(challenge.adminId)
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(`${this.ttlSeconds}s`)
      .sign(this.key);
  }

  async verify(token: string | undefined): Promise<LoginChallenge | null> {
    if (!token) return null;
    try {
      const { payload } = await jwtVerify(token, this.key, {
        issuer: ISSUER,
        audience: AUDIENCE,
        algorithms: [ALGORITHM],
      });
      if (!payload.sub) return null;
      return {
        adminId: payload.sub,
        version: typeof payload.ver === "number" ? payload.ver : 0,
        remember: payload.rem === true,
      };
    } catch (error) {
      if (error instanceof joseErrors.JOSEError) return null;
      throw error;
    }
  }
}
