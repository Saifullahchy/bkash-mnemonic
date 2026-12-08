"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { formatCount, formatNumber } from "@/lib/formatters";
import { useI18n } from "@/lib/i18n/I18nProvider";
import type { HeroImage } from "../types";

const AUTOPLAY_MS = 5000;

/**
 * Banner images uploaded on the admin "Homepage" page, in place of the built-in
 * "Share Offers, Win Prizes" card. One image is shown on its own; two or more slide
 * (swipe, dots, and every 5s unless the visitor prefers reduced motion or is hovering).
 * The box takes the first image's shape; other images fill it.
 */
export function HeroBanner({
  images,
  peopleSharingToday,
}: {
  images: HeroImage[];
  /** Null hides the "people sharing today" pill. */
  peopleSharingToday: number | null;
}) {
  const { locale, t } = useI18n();
  const first = images[0]!;
  const slides = images.length > 1;
  const trackRef = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);
  const [paused, setPaused] = useState(false);

  const goTo = useCallback((index: number) => {
    const track = trackRef.current;
    if (track) track.scrollTo({ left: index * track.clientWidth, behavior: "smooth" });
  }, []);

  useEffect(() => {
    if (!slides || paused) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => goTo((current + 1) % images.length), AUTOPLAY_MS);
    return () => window.clearInterval(timer);
  }, [slides, paused, current, images.length, goTo]);

  return (
    <section aria-label={t.hero.featured} className="relative flex flex-col items-center">
      <div
        ref={trackRef}
        onScroll={(e) => {
          const track = e.currentTarget;
          setCurrent(Math.round(track.scrollLeft / Math.max(1, track.clientWidth)));
        }}
        onPointerEnter={() => setPaused(true)}
        onPointerLeave={() => setPaused(false)}
        onFocus={() => setPaused(true)}
        onBlur={() => setPaused(false)}
        className={cn(
          "flex w-full overflow-hidden rounded-2xl shadow-[0_4px_4px_rgb(226_19_110/0.48)]",
          slides &&
            "snap-x snap-mandatory [scrollbar-width:none] overflow-x-auto overscroll-x-contain [&::-webkit-scrollbar]:hidden",
        )}
        style={{ aspectRatio: `${first.width} / ${first.height}` }}
      >
        {images.map((image, index) => (
          <div
            key={image.id}
            className="relative h-full w-full shrink-0 snap-center"
            aria-roledescription={slides ? "slide" : undefined}
            aria-label={
              slides
                ? t.hero.slideOf(
                    formatNumber(index + 1, locale),
                    formatNumber(images.length, locale),
                  )
                : undefined
            }
          >
            <Image
              src={image.url}
              alt=""
              fill
              preload={index === 0}
              sizes="(min-width: 768px) 1024px, 100vw"
              className="object-cover"
            />
          </div>
        ))}
      </div>

      {peopleSharingToday !== null && (
        <p
          className={cn(
            // Glass: a see-through pink tint over a blurred backdrop, with a glossy top
            // highlight. The tint (not plain frost) keeps the white text readable on the
            // part that hangs over the white page; the white border sets it apart from a
            // pink banner.
            "flex items-center gap-2 rounded-[50px] border-2 border-white/90 bg-[linear-gradient(rgb(255_255_255/0.32),rgb(255_255_255/0)_55%),linear-gradient(rgb(226_19_110/0.62),rgb(226_19_110/0.62))] px-3 py-1.5 text-sm whitespace-nowrap shadow-[inset_0_1px_1px_0_rgb(255_255_255/0.55),0_6px_14px_-4px_rgb(226_19_110/0.5)] backdrop-blur-xl backdrop-saturate-150",
            // Hangs from the banner's bottom edge: 10px of the 36px pill overlap it. "relative z-10"
            // keeps it above the images, which are positioned and would otherwise paint over it.
            "relative z-10 -mt-[10px]",
            !slides && "-mb-[20px]",
          )}
        >
          <span aria-hidden>🔥</span>
          <span className="leading-5 font-medium text-white">
            {t.hero.peopleSharingToday(formatCount(peopleSharingToday, locale))}
          </span>
        </p>
      )}

      {slides && (
        <div className="mt-2.5 flex items-center gap-1.5">
          {images.map((image, index) => (
            <button
              key={image.id}
              type="button"
              aria-label={t.hero.showBanner(formatNumber(index + 1, locale))}
              aria-current={index === current}
              onClick={() => goTo(index)}
              className={cn(
                "h-1.5 rounded-full transition-all",
                index === current ? "w-5 bg-[#e2136e]" : "w-1.5 bg-[#e2136e]/25",
              )}
            />
          ))}
        </div>
      )}
    </section>
  );
}
