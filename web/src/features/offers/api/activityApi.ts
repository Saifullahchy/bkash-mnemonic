import { withLocale, type Locale } from "@/lib/i18n/config";
import { baseApi } from "@/store/baseApi";
import type { OfferActivity } from "../types";

export const activityApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    /** Keyed by language: the labels come from the API in the page's language. */
    getMyActivity: build.query<OfferActivity[], Locale>({
      query: (locale) => withLocale("/me/activity", locale),
      providesTags: ["Activity"],
    }),
  }),
});

export const { useGetMyActivityQuery } = activityApi;
