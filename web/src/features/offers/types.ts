/** A campaign as returned by GET /v1/campaigns (PublicOfferDto in the API). */
export interface Offer {
  id: string;
  slug: string;
  merchantName: string;
  /** Card heading, e.g. "Foodi Food Fair". */
  title: string;
  /** Card sub-line, e.g. "Tk 200 discount on food orders". */
  subtitle: string;
  description: string;
  bannerUrl: string | null;
  logoUrl: string | null;
  validityLabel: string;
  startAt: string;
  endAt: string;
  status: "live" | "ended";
  reward: {
    title: string;
    /** Line above the prize on the shared-link page, e.g. "You could win an". */
    headline: string;
    rank: number;
    /** Artwork for the whole reward banner; null → the built-in banner. */
    bannerImageUrl: string | null;
    /** Prize picture: shared-link tile and the built-in reward banner. */
    tileImageUrl: string | null;
  };
  /** Unique opens across all participants (public social proof). */
  totalOpens: number;
  /** This campaign's own terms (sanitised HTML); null → the site-wide terms. */
  termsHtml: string | null;
  /** "Click to see the offer details" link on the shared-link page; null hides it. */
  offerFinderUrl: string | null;
}

export interface PublicStats {
  peopleSharingToday: number;
}

/** GET /v1/me/activity item: the participant's progress on one live campaign. */
export interface OfferActivity {
  campaignId: string;
  label: string;
  opens: number;
  shares: number;
  link: { code: string; url: string } | null;
}

/** GET /v1/content/homepage: set on the admin "Homepage" page. */
export interface HeroImage {
  id: string;
  url: string;
  width: number;
  height: number;
}

export interface HomepageSettings {
  /** Replace the built-in "Share Offers, Win Prizes" card; 2+ slide. */
  heroImages: HeroImage[];
  showPeopleSharing: boolean;
}
