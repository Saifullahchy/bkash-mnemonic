import type { AdminRole, SignInPlace } from "@/features/auth/api/authApi";
import { baseApi } from "@/store/baseApi";

export interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  isActive: boolean;
  twoFactorEnabled: boolean;
  /** Still on a temporary password. */
  mustChangePassword: boolean;
  /** Locked out by failed sign-ins until this time. */
  lockedUntil: string | null;
  lastLoginAt: string | null;
  createdAt: string;
}

/** The super admin chooses the member's password; `requireChange` makes them replace it. */
export interface NewMember {
  name: string;
  email: string;
  role: AdminRole;
  password: string;
  requireChange: boolean;
}

export const teamApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listTeam: build.query<TeamMember[], void>({
      query: () => "/admin/team",
      providesTags: ["Team"],
    }),
    memberSignInPlaces: build.query<SignInPlace[], string>({
      query: (id) => `/admin/team/${id}/sign-ins`,
    }),
    addMember: build.mutation<TeamMember, NewMember>({
      query: (body) => ({ url: "/admin/team", method: "POST", body }),
      invalidatesTags: ["Team"],
    }),
    updateMember: build.mutation<
      TeamMember,
      { id: string; name?: string; role?: AdminRole; isActive?: boolean }
    >({
      query: ({ id, ...body }) => ({ url: `/admin/team/${id}`, method: "PATCH", body }),
      invalidatesTags: ["Team", "Admin"],
    }),
    resetMemberPassword: build.mutation<
      TeamMember,
      { id: string; password: string; requireChange: boolean }
    >({
      query: ({ id, ...body }) => ({
        url: `/admin/team/${id}/reset-password`,
        method: "POST",
        body,
      }),
      invalidatesTags: ["Team"],
    }),
    resetMemberTwoFactor: build.mutation<TeamMember, string>({
      query: (id) => ({ url: `/admin/team/${id}/reset-2fa`, method: "POST" }),
      invalidatesTags: ["Team"],
    }),
    signOutMember: build.mutation<TeamMember, string>({
      query: (id) => ({ url: `/admin/team/${id}/sign-out`, method: "POST" }),
      invalidatesTags: ["Team"],
    }),
  }),
});

export const {
  useListTeamQuery,
  useMemberSignInPlacesQuery,
  useAddMemberMutation,
  useUpdateMemberMutation,
  useResetMemberPasswordMutation,
  useResetMemberTwoFactorMutation,
  useSignOutMemberMutation,
} = teamApi;
