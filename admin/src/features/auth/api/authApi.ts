import { baseApi } from "@/store/baseApi";

export type AdminRole = "super_admin" | "admin" | "support";

/** "admin" and "super_admin" can change things; "support" is read-only. */
export function canManage(role: AdminRole | undefined): boolean {
  return role === "admin" || role === "super_admin";
}

export interface Admin {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  /** Whether sign-in asks this account for an authenticator code. */
  twoFactorEnabled: boolean;
  /** Still on a temporary password: the panel asks for a new one before anything else. */
  mustChangePassword: boolean;
}

/** Only super admins manage the team. */
export function isSuperAdmin(role: AdminRole | undefined): boolean {
  return role === "super_admin";
}

export const ROLE_LABELS: Record<AdminRole, string> = {
  super_admin: "Super admin",
  admin: "Admin",
  support: "Support (view only)",
};

/**
 * What a correct password leads to. `twoFactor` is the step still to do: "code" = enter
 * a code from the authenticator app, "setup" = set the app up first, null = signed in.
 */
export interface LoginResult {
  admin: Admin | null;
  twoFactor: "code" | "setup" | null;
}

export interface TwoFactorSetup {
  /** The key to type into the app by hand when the QR code cannot be scanned. */
  secret: string;
  /** otpauth:// link the QR code carries. */
  uri: string;
}

/** A network (IP address) an account has signed in from. */
export interface SignInPlace {
  ip: string;
  userAgent: string;
  firstSeenAt: string;
  lastSeenAt: string;
  count: number;
  /** The network you are on right now. */
  current: boolean;
}

export const authApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    me: build.query<Admin, void>({
      query: () => "/admin/auth/me",
      transformResponse: (data: { admin: Admin }) => data.admin,
      providesTags: ["Admin"],
    }),
    login: build.mutation<LoginResult, { email: string; password: string; remember: boolean }>({
      query: (body) => ({ url: "/admin/auth/login", method: "POST", body }),
    }),
    twoFactorSetup: build.mutation<TwoFactorSetup, void>({
      query: () => ({ url: "/admin/auth/2fa/setup", method: "POST" }),
    }),
    twoFactorEnable: build.mutation<{ admin: Admin; backupCodes: string[] }, { code: string }>({
      query: (body) => ({ url: "/admin/auth/2fa/enable", method: "POST", body }),
    }),
    twoFactorVerify: build.mutation<{ admin: Admin }, { code: string }>({
      query: (body) => ({ url: "/admin/auth/2fa/verify", method: "POST", body }),
    }),
    mySignInPlaces: build.query<SignInPlace[], void>({
      query: () => "/admin/auth/sign-ins",
    }),
    changePassword: build.mutation<
      { admin: Admin },
      { currentPassword: string; newPassword: string }
    >({
      query: (body) => ({ url: "/admin/auth/password", method: "POST", body }),
      invalidatesTags: ["Admin"],
    }),
    logout: build.mutation<void, void>({
      query: () => ({ url: "/admin/auth/logout", method: "POST" }),
    }),
  }),
});

export const {
  useMeQuery,
  useLoginMutation,
  useLogoutMutation,
  useChangePasswordMutation,
  useMySignInPlacesQuery,
  useTwoFactorSetupMutation,
  useTwoFactorEnableMutation,
  useTwoFactorVerifyMutation,
} = authApi;
