import { logger } from "../../config/logger.js";

/** Outgoing text messages. Services depend on this, not on a provider. */
export interface SmsSender {
  /** `phone` is a local Bangladeshi number (01XXXXXXXXX). Rejects when the SMS was not accepted. */
  send(phone: string, message: string): Promise<void>;
}

/** The provider refused the message or could not be reached. */
export class SmsSendError extends Error {
  constructor(
    message: string,
    public readonly providerCode?: number,
  ) {
    super(message);
    this.name = "SmsSendError";
  }
}

interface BulkSmsBdOptions {
  apiUrl: string;
  apiKey: string;
  senderId: string;
  timeoutMs?: number;
}

/** BulkSMSBD answers 200 with a JSON body; 202 in `response_code` means "submitted". */
const BULKSMSBD_ACCEPTED = 202;

/**
 * Production: BulkSMSBD (bulksmsbd.net). Sent as a POST form so the API key stays out
 * of URLs (and so out of proxy and access logs).
 */
export class BulkSmsBdSender implements SmsSender {
  constructor(private readonly options: BulkSmsBdOptions) {}

  async send(phone: string, message: string): Promise<void> {
    const body = new URLSearchParams({
      api_key: this.options.apiKey,
      senderid: this.options.senderId,
      type: "text",
      // The provider wants the country code without "+": 8801XXXXXXXXX.
      number: `88${phone}`,
      message,
    });

    let response: Response;
    try {
      response = await fetch(this.options.apiUrl, {
        method: "POST",
        body,
        signal: AbortSignal.timeout(this.options.timeoutMs ?? 10_000),
      });
    } catch (error) {
      throw new SmsSendError(
        `SMS provider unreachable: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    const text = await response.text();
    let parsed: { response_code?: unknown; error_message?: unknown } = {};
    try {
      parsed = JSON.parse(text) as typeof parsed;
    } catch {
      // Not JSON: handled below as an unexpected answer.
    }
    const code = Number(parsed.response_code);
    if (!response.ok || code !== BULKSMSBD_ACCEPTED) {
      const reason =
        typeof parsed.error_message === "string" && parsed.error_message
          ? parsed.error_message
          : `HTTP ${response.status}`;
      throw new SmsSendError(
        `SMS provider refused the message: ${reason}`,
        Number.isFinite(code) ? code : undefined,
      );
    }
  }
}

/**
 * Development: writes the message to the server log instead of sending it, so login
 * can be tried without spending SMS credit. Never used in production (see env.ts).
 */
export class LogSmsSender implements SmsSender {
  send(phone: string, message: string): Promise<void> {
    logger.info({ phone, message }, "SMS not sent (SMS_DRIVER=log)");
    return Promise.resolve();
  }
}
