import { baseApi } from "@/store/baseApi";

export interface TermsVersionSummary {
  version: number;
  title: string;
  savedAt: string;
  updatedByName: string | null;
}

/** Optional Bangla version; "" = not translated (the site shows the default text). */
export interface TermsBangla {
  title: string;
  summary: string;
  html: string;
}

export interface AdminTerms {
  title: string;
  summary: string;
  html: string;
  bn: TermsBangla;
  version: number;
  updatedAt: string;
  updatedByName: string | null;
  restoredFrom: number | null;
  history: TermsVersionSummary[];
}

export interface SaveTermsInput {
  title: string;
  summary: string;
  html: string;
  bn: TermsBangla;
  /** Version the editor was loaded from (the API rejects stale saves). */
  baseVersion: number | null;
}

export const termsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getTerms: build.query<AdminTerms | null, void>({
      query: () => "/admin/content/terms",
      providesTags: ["Terms"],
    }),
    saveTerms: build.mutation<AdminTerms, SaveTermsInput>({
      query: (body) => ({ url: "/admin/content/terms", method: "PUT", body }),
      invalidatesTags: ["Terms", "CampaignList"],
    }),
    restoreTerms: build.mutation<AdminTerms, number>({
      query: (version) => ({
        url: "/admin/content/terms/restore",
        method: "POST",
        body: { version },
      }),
      invalidatesTags: ["Terms", "CampaignList"],
    }),
  }),
});

export const { useGetTermsQuery, useSaveTermsMutation, useRestoreTermsMutation } = termsApi;
