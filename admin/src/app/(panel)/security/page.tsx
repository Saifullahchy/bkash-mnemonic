import type { Metadata } from "next";
import { SecurityScreen } from "@/features/security/components/SecurityScreen";

/** Rendered only after the client-side session check (see AdminShell), so skip instant-navigation validation. */
export const instant = false;

export const metadata: Metadata = { title: "Security" };

export default function SecurityPage() {
  return <SecurityScreen />;
}
