"use client";

import { useMyActivity } from "../hooks/useMyActivity";
import type { HeroImage } from "../types";
import { HeroBanner } from "./HeroBanner";
import { HowItWorks } from "./HowItWorks";
import { SharingActivity } from "./SharingActivity";

/**
 * Guests see the banner images from the admin "Homepage" page, or the built-in
 * "how it works" card when there are none; participants who have made a share link see
 * their own progress instead.
 */
export function HomeHero({
  heroImages,
  peopleSharingToday,
}: {
  heroImages: HeroImage[];
  /** Null when the admin turned the count off. */
  peopleSharingToday: number | null;
}) {
  const { activity, isLoading } = useMyActivity();

  if (isLoading) {
    return (
      <div aria-hidden className="bg-brand-50 h-[244px] animate-pulse rounded-2xl md:h-[340px]" />
    );
  }
  // Only offers the participant has made a link for: nothing can have been opened without one.
  const shared = activity?.filter((item) => item.link !== null) ?? [];
  if (shared.length > 0) return <SharingActivity activity={shared} />;
  if (heroImages.length > 0)
    return <HeroBanner images={heroImages} peopleSharingToday={peopleSharingToday} />;
  return <HowItWorks peopleSharingToday={peopleSharingToday} />;
}
