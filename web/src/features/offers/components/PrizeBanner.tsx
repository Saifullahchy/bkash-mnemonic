"use client";

import Image from "next/image";
import { formatNumber } from "@/lib/formatters";
import { useI18n } from "@/lib/i18n/I18nProvider";
import type { Offer } from "../types";

interface PrizeBannerProps {
  reward: Offer["reward"];
  /** Sweep a soft gold shine across once (used when the details popup opens). */
  shine?: boolean;
}

/**
 * The offer's reward banner: the artwork uploaded in the admin panel, or the
 * built-in banner below when the campaign has none. Uploaded artwork keeps its 320×88
 * shape (Figma) and grows with the card, so it is never trimmed; the built-in banner takes
 * the same shape, so cards with and without artwork line up.
 */
export function PrizeBanner({ reward, shine = false }: PrizeBannerProps) {
  const { t } = useI18n();
  if (!reward.bannerImageUrl) return <DefaultPrizeBanner reward={reward} shine={shine} />;
  return (
    <div className="relative aspect-[320/88] w-full overflow-hidden rounded-[14px]">
      <Image
        src={reward.bannerImageUrl}
        alt={t.prize.bannerAlt(reward.title)}
        fill
        sizes="(min-width: 768px) 480px, (min-width: 480px) 394px, calc(100vw - 54px)"
        className="object-cover"
      />
      {shine && <Shine />}
    </div>
  );
}

/**
 * "Reward banner" (Figma node 480:785), 320×88 in the design and the same shape at any
 * width. Vertical positions are percentages of that 88px height and the text block is
 * centred, so the layout matches Figma on a phone and scales on wider cards.
 * The prize picture (uploaded in the admin panel) sits where Figma draws the phone:
 * right-aligned and 74.52px of the 88px tall, in an 84×74.52 box.
 */
function DefaultPrizeBanner({ reward, shine }: PrizeBannerProps) {
  const { locale, t } = useI18n();
  return (
    <div className="relative aspect-[320/88] w-full overflow-hidden rounded-[14px] border-[1.5px] border-[#ffd633] bg-gradient-to-r from-[#4d082b] via-[#b80d57] via-55% to-[#ed3385] shadow-[0_0_14px_1px_rgb(255_214_51/0.25)]">
      <Decoration
        src="/images/offer/reward-glow.svg"
        size={170}
        className="top-1/2 right-[-55.5px] -translate-y-1/2"
      />
      <Decoration
        src="/images/offer/sparkle-12.svg"
        size={12}
        className="top-[12%] right-[111.5px]"
      />
      <Decoration src="/images/offer/sparkle-8.svg" size={8} className="top-[12%] right-[-6.5px]" />
      <Decoration src="/images/offer/sparkle-9.svg" size={9} className="top-[69%] right-[74.5px]" />
      <Decoration
        src="/images/offer/sparkle-7.svg"
        size={7}
        className="top-[66.5%] right-[138.5px]"
      />

      {reward.tileImageUrl && (
        <div className="absolute top-[6.25%] right-[9.85px] aspect-[84/74.52] h-[84.7%]">
          <Image
            src={reward.tileImageUrl}
            alt=""
            fill
            sizes="(min-width: 768px) 120px, 84px"
            unoptimized
            className="object-contain object-right"
          />
        </div>
      )}

      <div className="absolute inset-y-0 left-[14.5px] flex w-[65%] flex-col items-start justify-center md:left-5">
        <p className="text-[9px] leading-[normal] font-bold tracking-[0.9px] whitespace-nowrap text-[#ffd973] uppercase md:text-[11px]">
          {t.prize.topSharerWins}
        </p>
        <p className="mt-0.5 max-w-full truncate text-lg leading-[normal] font-extrabold text-white md:mt-1 md:text-2xl">
          {reward.title}
        </p>
        <p className="mt-1.5 flex items-center gap-1 rounded-full bg-gradient-to-r from-[#ffeda6] to-[#ffc74d] px-2.5 py-1 leading-[normal] whitespace-nowrap md:mt-2 md:px-3">
          <span aria-hidden className="text-[11px] text-black md:text-[13px]">
            🏆
          </span>
          <span className="text-[10px] font-bold text-[#21181c] md:text-xs">
            {t.prize.rank(formatNumber(reward.rank, locale))}
          </span>
        </p>
      </div>

      {shine && <Shine />}

      {/* inner gold glow on top of everything, like Figma's inner shadow */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-[inherit] shadow-[inset_0_0_10px_0_rgb(255_214_51/0.55)]"
      />
    </div>
  );
}

function Shine() {
  return (
    <span
      aria-hidden
      className="motion-safe:animate-shine pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-[#ffe9a8]/45 to-transparent opacity-0 motion-safe:opacity-100"
    />
  );
}

function Decoration({ src, size, className }: { src: string; size: number; className: string }) {
  return (
    <Image
      src={src}
      alt=""
      aria-hidden
      width={size}
      height={size}
      unoptimized
      className={`pointer-events-none absolute max-w-none ${className}`}
    />
  );
}
