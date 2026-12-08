import { baseApi, type ApiMeta } from "@/store/baseApi";

export interface ActivityEntry {
  id: string;
  at: string;
  /** `id` is null for a sign-in attempt with an email that matches no account. */
  admin: { id: string | null; email: string; name: string };
  /** "<area>.<verb>", e.g. "auth.login", "campaigns.publish". */
  action: string;
  outcome: "success" | "failure";
  method: string;
  path: string;
  status: number;
  targetId: string | null;
  reason: string | null;
  ip: string;
  userAgent: string;
}

export interface ActivityFilter {
  page: number;
  limit: number;
  adminId?: string;
  area?: string;
  outcome?: "success" | "failure";
  ip?: string;
  /** ISO timestamps. */
  from?: string;
  to?: string;
}

export interface ActivityPage {
  items: ActivityEntry[];
  total: number;
}

export const activityApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    activity: build.query<ActivityPage, ActivityFilter>({
      query: (filter) => ({
        url: "/admin/audit-logs",
        // Empty filters are left out: the API rejects blank values.
        params: Object.fromEntries(
          Object.entries(filter).filter(([, value]) => value !== undefined && value !== ""),
        ),
      }),
      transformResponse: (items: ActivityEntry[], meta: ApiMeta | undefined) => ({
        items,
        total: Number((meta?.envelope as { total?: number } | undefined)?.total ?? items.length),
      }),
    }),
  }),
});

export const { useActivityQuery } = activityApi;
