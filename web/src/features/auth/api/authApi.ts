import { baseApi } from "@/store/baseApi";
import type { RootState } from "@/store/store";

export interface Participant {
  id: string;
  phone: string;
}

export interface SessionResponse {
  participant: Participant | null;
}

/**
 * Answer to "log this number in": logged in (`participant`), or a code was sent by SMS
 * and must be confirmed first (`otp`, with the form's countdowns).
 */
export interface PhoneLoginResponse extends SessionResponse {
  otp?: { expiresInSeconds: number; resendInSeconds: number };
}

export const authApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    /** Source of truth for "who is logged in" (guests get participant: null). */
    getSession: build.query<SessionResponse, void>({
      query: () => "/auth/session",
      providesTags: ["Session"],
    }),
    loginWithPhone: build.mutation<PhoneLoginResponse, { phone: string }>({
      query: (body) => ({ url: "/auth/phone", method: "POST", body }),
    }),
    verifyOtp: build.mutation<SessionResponse, { phone: string; code: string }>({
      query: (body) => ({ url: "/auth/phone/verify", method: "POST", body }),
    }),
    logout: build.mutation<SessionResponse, void>({
      query: () => ({ url: "/auth/logout", method: "POST" }),
    }),
  }),
});

export const { useGetSessionQuery, useLoginWithPhoneMutation, useVerifyOtpMutation } = authApi;

const selectSession = authApi.endpoints.getSession.select();

export const selectParticipant = (state: RootState): Participant | null =>
  selectSession(state).data?.participant ?? null;
