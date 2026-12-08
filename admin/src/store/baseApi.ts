import {
  createApi,
  fetchBaseQuery,
  type BaseQueryFn,
  type FetchArgs,
  type FetchBaseQueryError,
  type FetchBaseQueryMeta,
} from "@reduxjs/toolkit/query/react";
import { isApiSuccess } from "@/lib/api/envelope";
import { getApiErrorCode, getApiErrorDetails } from "@/lib/api/errors";
import { API_BASE } from "@/lib/env";

/** RTK Query meta plus the envelope's `meta` (pagination, tab counts…). */
export type ApiMeta = FetchBaseQueryMeta & { envelope?: Record<string, unknown> };

const rawBaseQuery = fetchBaseQuery({
  baseUrl: API_BASE,
  credentials: "include", // httpOnly admin session cookie
  timeout: 20_000,
});

/**
 * The API refuses a session used from another network than the one it was started on.
 * Send the admin to the sign-in page: with an authenticator a code is enough
 * (`verify=1`, the API has already set the login challenge), otherwise the full form.
 */
function handleNetworkChanged(error: FetchBaseQueryError): void {
  if (typeof window === "undefined" || error.status !== 401) return;
  if (getApiErrorCode(error) !== "NETWORK_CHANGED") return;
  if (window.location.pathname.startsWith("/login")) return;
  const details = getApiErrorDetails(error) as { twoFactor?: string | null } | undefined;
  const next = encodeURIComponent(window.location.pathname + window.location.search);
  const reason = details?.twoFactor === "code" ? "verify=1" : "moved=1";
  // A full page load on purpose: it drops everything cached from the refused session.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign(`/login?${reason}&next=${next}`);
}

/**
 * Unwraps `{ success, data, meta }`: endpoints receive `data`, and list
 * endpoints read `meta.envelope` in transformResponse. Errors keep the API's
 * error body in `error.data` (see lib/api/errors.ts).
 */
const baseQuery: BaseQueryFn<
  string | FetchArgs,
  unknown,
  FetchBaseQueryError,
  object,
  ApiMeta
> = async (args, api, extra) => {
  const result = await rawBaseQuery(args, api, extra);
  if (result.error) handleNetworkChanged(result.error);
  if (result.error || !isApiSuccess<unknown>(result.data)) return result;
  return {
    data: result.data.data,
    meta: { ...result.meta, envelope: result.data.meta } as ApiMeta,
  };
};

export const baseApi = createApi({
  reducerPath: "api",
  baseQuery,
  tagTypes: [
    "Admin",
    "Team",
    "IpRules",
    "Campaign",
    "CampaignList",
    "MerchantList",
    "Homepage",
    "Leaderboard",
    "Participant",
    "ParticipantList",
    "Terms",
    "OtpSettings",
    "Exports",
  ],
  endpoints: () => ({}),
});
