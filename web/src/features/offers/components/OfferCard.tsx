"use client";

import Image from "next/image";
import { CopiedCheck } from "@/features/share/components/CopiedCheck";
import { useShareActions } from "@/features/share/hooks/useShareActions";
import { cn } from "@/lib/cn";
import { startShare } from "@/features/share/thunks";
import { formatCount } from "@/lib/formatters";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { useAppDispatch } from "@/store/hooks";
import { modalOpened } from "@/store/slices/uiSlice";
import { useMyActivityFor } from "../hooks/useMyActivity";
import type { Offer } from "../types";
import { OfferBanner } from "./OfferBanner";
import { PrizeBanner } from "./PrizeBanner";

/**
 * Offer card: Figma "5" (node 480:771), the same at every screen width.
 */
export function OfferCard({ offer, priority }: { offer: Offer; priority?: boolean }) {
  const dispatch = useAppDispatch();
  const { locale, t } = useI18n();
  const mine = useMyActivityFor(offer.id);
  const { copyLink, copied, copyCount } = useShareActions(offer);

  const handleCopy = () => {
    // Copy instantly when the link already exists (keeps the click's clipboard
    // permission); otherwise go through login / link creation in the share modal.
    if (mine?.link) void copyLink(mine.link.url);
    else dispatch(startShare(offer.id));
  };

  const titleId = `offer-${offer.id}-title`;
  const detailsClassName =
    "group flex shrink-0 items-center gap-1 rounded-full border border-[#e3126e] px-3 py-1.5 text-[11px] font-medium whitespace-nowrap text-[#e3126e] transition-[background-color,transform] duration-150 hover:bg-[#e3126e]/5 active:scale-95";
  const detailsLabel = (
    <>
      {t.offers.detailsButton}{" "}
      <span
        aria-hidden
        className="inline-block transition-transform duration-200 group-hover:translate-x-0.5"
      >
        →
      </span>
    </>
  );

  return (
    <article aria-labelledby={titleId} className="h-full">
      <div className="flex h-full flex-col overflow-clip rounded-[22px] border border-[#dadada] bg-white shadow-[0_6px_20px_0_rgb(0_0_0/0.1)]">
        <OfferBanner
          offer={offer}
          alt={t.offers.bannerAlt(offer.merchantName)}
          sizes="(min-width: 1100px) 510px, (min-width: 768px) calc(50vw - 40px), (min-width: 480px) 424px, calc(100vw - 26px)"
          priority={priority}
        />

        {/* Offer info */}
        <div className="flex items-center justify-between gap-3 py-3 pr-3.5 pl-[17px] leading-[normal]">
          <div className="flex min-w-0 flex-col gap-1">
            <h3 id={titleId} className="truncate text-[13px] leading-4 font-bold text-[#21171c]">
              {offer.title}
            </h3>
            <p className="truncate text-[10.5px] leading-[13px] text-[#73696e]">{offer.subtitle}</p>
          </div>
          {/*
            Goes to the campaign's own offer finder page (set in the admin campaign form);
            campaigns without one open the details popup instead.
          */}
          {offer.offerFinderUrl ? (
            <a
              href={offer.offerFinderUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={detailsClassName}
            >
              {detailsLabel}
            </a>
          ) : (
            <button
              type="button"
              onClick={() => dispatch(modalOpened({ type: "offerDetails", campaignId: offer.id }))}
              className={detailsClassName}
            >
              {detailsLabel}
            </button>
          )}
        </div>

        {/* Divider (1px spacer in the design) */}
        <div aria-hidden className="h-px" />

        {/* Reward row */}
        <div className="px-3.5 py-2">
          <PrizeBanner reward={offer.reward} />
        </div>

        {/*
        Stats: only for a logged-in participant — the opens counted on *their* share
        link for this campaign (matched to their phone number via the session).
        Guests see no text, but the row keeps its Figma height (15.67px line + 12px)
        so the spacing between the reward banner and the buttons stays the same.
      */}
        <div className="flex min-h-[27.67px] justify-center px-3.5 pb-3">
          {mine && (
            <p className="flex items-center gap-1.5 text-[11.5px] leading-[normal] text-[#73696e]">
              <Image
                src="/images/icons/tap.svg"
                alt=""
                aria-hidden
                width={12.7}
                height={15.67}
                unoptimized
              />
              <span>
                <span className="font-bold text-[#21171c]">{formatCount(mine.opens, locale)}</span>{" "}
                {t.offers.openedYourLink(mine.opens)}
              </span>
            </p>
          )}
        </div>

        {/* Actions */}
        <div className="flex gap-2.5 px-3.5 pb-2.5">
          <button
            type="button"
            onClick={handleCopy}
            aria-live="polite"
            className="flex h-11 flex-1 items-center justify-center overflow-hidden rounded-xl border-[1.25px] border-[#e3126e] bg-white text-[13px] leading-[normal] font-semibold text-[#e3126e] transition-[background-color,transform] duration-150 hover:bg-[#e3126e]/5 active:scale-[0.98]"
          >
            {/* keyed so the pop replays on every copy without remounting the button */}
            <span
              key={copyCount}
              className={cn(
                "flex items-center gap-2",
                copyCount > 0 && "motion-safe:animate-soft-in",
              )}
            >
              {copied ? (
                <CopiedCheck
                  circle={false}
                  stroke="#e3126e"
                  className="size-4 place-items-center"
                />
              ) : (
                <Image
                  src="/images/icons/copy.svg"
                  alt=""
                  aria-hidden
                  width={12.81}
                  height={16}
                  unoptimized
                />
              )}
              {copied ? t.offers.copied : t.offers.copyLink}
            </span>
          </button>
          <button
            type="button"
            onClick={() => dispatch(startShare(offer.id))}
            className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#e3126e] text-[13px] font-semibold text-white shadow-[0_4px_12px_0_rgb(227_18_110/0.28)] transition-colors hover:bg-[#c70f60]"
          >
            <Image
              src="/images/icons/send.svg"
              alt=""
              aria-hidden
              width={13}
              height={13}
              unoptimized
            />
            {t.offers.share}
          </button>
        </div>

        {/* Terms */}
        <div className="flex justify-center pt-0.5 pb-3">
          <button
            type="button"
            onClick={() => dispatch(modalOpened({ type: "terms", campaignId: offer.id }))}
            className="text-xs leading-[15px] font-medium text-[#73696e] underline hover:text-[#21171c]"
          >
            {t.terms.title}
          </button>
        </div>
      </div>
    </article>
  );
}
