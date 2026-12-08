import type { SerializedError } from "@reduxjs/toolkit";
import type { FetchBaseQueryError } from "@reduxjs/toolkit/query";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { isApiErrorBody } from "./envelope";

/** Error code from an RTK Query error, if the API sent one. */
export function getApiErrorCode(error: FetchBaseQueryError | SerializedError | undefined) {
  if (error && "status" in error && isApiErrorBody(error.data)) return error.data.error.code;
  return undefined;
}

/**
 * A message safe to show users for any RTK Query error, in the visitor's language
 * (`messages` is `t.errors`). Codes without a translation show the API's own message.
 */
export function getApiErrorMessage(
  error: FetchBaseQueryError | SerializedError | undefined,
  messages: Dictionary["errors"],
): string {
  if (!error) return messages.generic;
  if ("status" in error) {
    if (error.status === "FETCH_ERROR" || error.status === "TIMEOUT_ERROR") {
      return messages.network;
    }
    if (isApiErrorBody(error.data)) {
      return messages.byCode[error.data.error.code] ?? error.data.error.message;
    }
  }
  return messages.generic;
}
