import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Header } from "@/components/layout/Header";
import { Container } from "@/components/layout/Container";
import { getSiteOgImage } from "@/features/offers/api/homeData";
import { getShareLanding } from "@/features/tracking/api/landingData";
import { ShareLandingView } from "@/features/tracking/components/ShareLandingView";
import { getI18n } from "@/lib/i18n/server";

/**
 * Rich previews when the link is pasted into WhatsApp/Messenger. Crawlers get
 * the fully rendered HTML (they never run the open beacon, so they never count).
 */
export async function generateMetadata({
  params,
}: PageProps<"/[lang]/s/[code]">): Promise<Metadata> {
  const { code } = await params;
  const landing = await getShareLanding(code);
  if (!landing) {
    const { t } = await getI18n();
    return { title: t.meta.offerNotFound, robots: { index: false } };
  }

  const { offer } = landing;
  const title = `${offer.title} — ${offer.subtitle}`;
  // An offer without its own banner falls back to the site-wide preview image.
  const images = offer.bannerUrl
    ? [{ url: offer.bannerUrl, width: 686, height: 304 }]
    : [await getSiteOgImage()];
  // The campaign's "Offer description" from the admin panel; the offer title when it is empty.
  const description = offer.description || offer.subtitle;
  return {
    title,
    description,
    // Personal share links must not be indexed by search engines.
    robots: { index: false, follow: false },
    openGraph: { title, description, images, type: "website" },
    twitter: { card: "summary_large_image", title, description, images: images.map((i) => i.url) },
  };
}

async function Landing({ params }: { params: PageProps<"/[lang]/s/[code]">["params"] }) {
  const { code } = await params;
  const landing = await getShareLanding(code);
  if (!landing) notFound();
  return <ShareLandingView landing={landing} />;
}

async function LandingSkeleton() {
  const { t } = await getI18n();
  return (
    <Container className="px-4 pt-14 pb-8 md:max-w-[448px] md:px-4">
      <span className="sr-only">{t.landing.loading}</span>
      <div aria-hidden className="space-y-3.5 rounded-[28px] border-[1.5px] border-[#f6c7d9] p-2">
        <div className="mx-1 mt-1.5 h-7 w-64 animate-pulse rounded-full bg-[#fdf0f6]" />
        <div className="h-[140px] animate-pulse rounded-[20px] bg-zinc-200" />
        <div className="h-[47px] animate-pulse rounded-lg bg-[#fff4f8]" />
        <div className="h-[200px] animate-pulse rounded-[20px] bg-[#fdf0f6]" />
      </div>
    </Container>
  );
}

export default function ShareLandingPage({ params }: PageProps<"/[lang]/s/[code]">) {
  return (
    <>
      {/* Figma "C — One ticket": header with only the language toggle, no footer. */}
      <Header minimal />
      <main className="flex-1">
        <Suspense fallback={<LandingSkeleton />}>
          <Landing params={params} />
        </Suspense>
      </main>
    </>
  );
}
