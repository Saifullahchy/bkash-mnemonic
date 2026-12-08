import type { Metadata } from "next";
import { ActivityScreen } from "@/features/activity/components/ActivityScreen";

/** Rendered only after the client-side session check (see AdminShell), so skip instant-navigation validation. */
export const instant = false;

export const metadata: Metadata = { title: "Activity Log" };

export default function ActivityPage() {
  return <ActivityScreen />;
}
