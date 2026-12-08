import Image from "next/image";
import { cn } from "@/lib/cn";
import type { Offer } from "../types";

interface OfferBannerProps {
  offer: Pick<Offer, "bannerUrl" | "merchantName" | "subtitle">;
  /** Describes the banner image, in the visitor's language (`t.offers.bannerAlt`). */
  alt: string;
  sizes: string;
  /** Above-the-fold image: preload it (LCP). */
  priority?: boolean;
  className?: string;
}

/**
 * 16:7 offer banner, the shape campaign banners are made in, so the whole image shows at
 * every screen width; a branded placeholder when no banner was uploaded yet.
 */
export function OfferBanner({ offer, alt, sizes, priority, className }: OfferBannerProps) {
  return (
    <div className={cn("relative aspect-[16/7] overflow-clip bg-zinc-900", className)}>
      {offer.bannerUrl ? (
        <Image
          src={offer.bannerUrl}
          alt={alt}
          fill
          sizes={sizes}
          preload={priority}
          // SVGs are not run through the image optimizer.
          unoptimized={offer.bannerUrl.endsWith(".svg")}
          className="object-cover"
        />
      ) : (
        <div className="from-brand-700 to-brand-400 flex size-full flex-col items-center justify-center bg-gradient-to-br px-6 text-center text-white">
          <span className="text-2xl font-extrabold tracking-tight">{offer.merchantName}</span>
          <span className="mt-1 text-sm text-white/85">{offer.subtitle}</span>
        </div>
      )}
    </div>
  );
}
