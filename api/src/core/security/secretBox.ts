import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from "node:crypto";

const VERSION = "v1";

/**
 * Encrypts small secrets before they are stored (authenticator secrets), so a copy of
 * the database alone cannot be used to produce login codes. AES-256-GCM with a random
 * nonce per value; the key never leaves the server's environment.
 */
export class SecretBox {
  private readonly encryptionKey: Buffer;
  private readonly macKey: Buffer;

  /** `purpose` separates keys, so the same key material can safely back several uses. */
  constructor(keyMaterial: string, purpose: string) {
    const derive = (info: string) =>
      Buffer.from(hkdfSync("sha256", keyMaterial, Buffer.alloc(0), `${purpose}:${info}`, 32));
    this.encryptionKey = derive("encrypt");
    this.macKey = derive("mac");
  }

  encrypt(plain: string): string {
    const nonce = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.encryptionKey, nonce);
    const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
    return [VERSION, nonce, cipher.getAuthTag(), data]
      .map((part) => (typeof part === "string" ? part : part.toString("base64url")))
      .join(".");
  }

  /** Null when the value was tampered with or encrypted under another key. */
  decrypt(boxed: string): string | null {
    const [version, nonce, tag, data] = boxed.split(".");
    if (version !== VERSION || !nonce || !tag || data === undefined) return null;
    try {
      const decipher = createDecipheriv(
        "aes-256-gcm",
        this.encryptionKey,
        Buffer.from(nonce, "base64url"),
      );
      decipher.setAuthTag(Buffer.from(tag, "base64url"));
      return Buffer.concat([
        decipher.update(Buffer.from(data, "base64url")),
        decipher.final(),
      ]).toString("utf8");
    } catch {
      return null;
    }
  }

  /**
   * A keyed fingerprint for values that are looked up but never read back (backup
   * codes). Keyed, so the stored value cannot be guessed offline from the database.
   */
  fingerprint(value: string): string {
    return createHmac("sha256", this.macKey).update(value).digest("base64url");
  }
}
