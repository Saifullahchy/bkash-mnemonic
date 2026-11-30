import { baseApi } from "@/store/baseApi";
import type { Merchant } from "../types";

/** Saved merchants for the campaign form (created and changed by saving a campaign). */
export const merchantsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listMerchants: build.query<Merchant[], void>({
      query: () => ({ url: "/admin/merchants", params: { limit: 500 } }),
      providesTags: ["MerchantList"],
    }),
    listMerchantCategories: build.query<string[], void>({
      query: () => "/admin/merchants/categories",
      providesTags: ["MerchantList"],
    }),
  }),
});

export const { useListMerchantsQuery, useListMerchantCategoriesQuery } = merchantsApi;
