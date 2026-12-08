import { baseApi } from "@/store/baseApi";

export interface OtpMessages {
  en: string;
  bn: string;
}

/** Mirrors the admin OTP answer in offer-finder-api (modules/otp/adminOtp.routes.ts). */
export interface OtpSettings {
  /** Whether the offer site asks for an SMS code at login (set on the server, not here). */
  enabled: boolean;
  /** "bulksmsbd" sends real SMS; "log" only writes codes to the server log. */
  driver: "bulksmsbd" | "log";
  /** The language every login SMS is sent in. */
  language: keyof OtpMessages;
  /** The texts in use. */
  messages: OtpMessages;
  /** The built-in texts. */
  defaults: OtpMessages;
}

export const otpApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getOtpSettings: build.query<OtpSettings, void>({
      query: () => "/admin/otp",
      providesTags: ["OtpSettings"],
    }),
    saveOtpMessages: build.mutation<OtpSettings, OtpMessages & { language: keyof OtpMessages }>({
      query: (body) => ({ url: "/admin/otp", method: "PUT", body }),
      // Show the answer straight away (no refetch flicker).
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        const { data } = await queryFulfilled.catch(() => ({ data: null }));
        if (data) dispatch(otpApi.util.upsertQueryData("getOtpSettings", undefined, data));
      },
    }),
  }),
});

export const { useGetOtpSettingsQuery, useSaveOtpMessagesMutation } = otpApi;
