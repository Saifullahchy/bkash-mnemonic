import { baseApi } from "@/store/baseApi";

/** Mirrors HomepageDto in offer-finder-api. */
export interface Homepage {
  heroImages: { id: string; url: string; width: number; height: number }[];
  showPeopleSharing: boolean;
}

export const homepageApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getHomepage: build.query<Homepage, void>({
      query: () => "/admin/homepage",
      providesTags: ["Homepage"],
    }),
    updateHomepage: build.mutation<Homepage, { imageIds?: string[]; showPeopleSharing?: boolean }>({
      query: (body) => ({ url: "/admin/homepage", method: "PATCH", body }),
      // Show the answer straight away (no refetch flicker).
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        const { data } = await queryFulfilled.catch(() => ({ data: null }));
        if (data) dispatch(homepageApi.util.upsertQueryData("getHomepage", undefined, data));
      },
    }),
    addHeroImage: build.mutation<Homepage, File>({
      query: (file) => {
        const form = new FormData();
        form.append("file", file);
        return { url: "/admin/homepage/images", method: "POST", body: form };
      },
      invalidatesTags: ["Homepage"],
    }),
    removeHeroImage: build.mutation<Homepage, string>({
      query: (id) => ({ url: `/admin/homepage/images/${id}`, method: "DELETE" }),
      invalidatesTags: ["Homepage"],
    }),
  }),
});

export const {
  useGetHomepageQuery,
  useUpdateHomepageMutation,
  useAddHeroImageMutation,
  useRemoveHeroImageMutation,
} = homepageApi;
