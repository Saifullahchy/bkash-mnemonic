import { baseApi } from "@/store/baseApi";

export type IpRuleKind = "allow" | "block";

export interface IpRule {
  id: string;
  kind: IpRuleKind;
  /** One address ("203.0.113.7") or a range ("203.0.113.0/24"). */
  range: string;
  note: string;
  createdByName: string;
  createdAt: string;
}

export interface IpRulesOverview {
  /** On = only the allowed list reaches the panel. */
  allowlistEnabled: boolean;
  rules: IpRule[];
  /** The address you are on right now. */
  yourIp: string;
  yourIpAllowed: boolean;
}

export const securityApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    ipRules: build.query<IpRulesOverview, void>({
      query: () => "/admin/security/ip-rules",
      providesTags: ["IpRules"],
    }),
    addIpRule: build.mutation<IpRule, { kind: IpRuleKind; range: string; note: string }>({
      query: (body) => ({ url: "/admin/security/ip-rules", method: "POST", body }),
      invalidatesTags: ["IpRules"],
    }),
    removeIpRule: build.mutation<{ removed: boolean }, string>({
      query: (id) => ({ url: `/admin/security/ip-rules/${id}`, method: "DELETE" }),
      invalidatesTags: ["IpRules"],
    }),
    setAllowlist: build.mutation<IpRulesOverview, boolean>({
      query: (enabled) => ({ url: "/admin/security/allowlist", method: "PUT", body: { enabled } }),
      invalidatesTags: ["IpRules"],
    }),
  }),
});

export const {
  useIpRulesQuery,
  useAddIpRuleMutation,
  useRemoveIpRuleMutation,
  useSetAllowlistMutation,
} = securityApi;
