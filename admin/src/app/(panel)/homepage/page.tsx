import type { Metadata } from "next";
import { HomepageScreen } from "@/features/homepage/components/HomepageScreen";

/** Rendered only after the client-side session check (see AdminShell), so skip instant-navigation validation. */
export const instant = false;

export const metadata: Metadata = { title: "Homepage" };

export default function HomepagePage() {
  return <HomepageScreen />;
}
