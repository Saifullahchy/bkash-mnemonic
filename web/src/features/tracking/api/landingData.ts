import "server-only";
import { cache } from "react";
import { apiGetOptional } from "@/lib/api/server";
import { withLocale } from "@/lib/i18n/config";
import { getLocale } from "@/lib/i18n/server";
import type { ShareLanding } from "../types";

const SHARE_CODE = /^[0-9A-Za-z]{8}$/;

/**
 * Landing data for /s/{code}, or null for unknown codes. Wrapped in React
 * `cache` so generateMetadata and the page share ONE request per render
 * (each request mints a fresh single-use open token). The offer comes in the
 * page's language.
 */
export const getShareLanding = cache(async (code: string): Promise<ShareLanding | null> => {
  if (!SHARE_CODE.test(code)) return null;
  return apiGetOptional<ShareLanding>(withLocale(`/share/${code}`, await getLocale()));
});
