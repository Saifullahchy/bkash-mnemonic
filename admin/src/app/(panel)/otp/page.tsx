import type { Metadata } from "next";
import { OtpScreen } from "@/features/otp/components/OtpScreen";

/** Rendered only after the client-side session check (see AdminShell), so skip instant-navigation validation. */
export const instant = false;

export const metadata: Metadata = { title: "OTP SMS" };

export default function OtpPage() {
  return <OtpScreen />;
}
