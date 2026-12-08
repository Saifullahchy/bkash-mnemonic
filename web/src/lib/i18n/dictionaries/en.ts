import { pluralize } from "@/lib/formatters";

/**
 * English interface text. This file defines the shape every language must follow
 * (see `Dictionary`); counts arrive already formatted for the language.
 */
export const en = {
  meta: {
    title: "Share Offers, Win Prizes",
    description: "Pick an offer, share it with your friends, and win prizes.",
    offerNotFound: "Offer not found",
  },
  language: {
    label: "Language",
  },
  auth: {
    login: "Login",
    logout: "Logout",
  },
  login: {
    title: "Get your offer link",
    subtitle: "Enter your mobile number to generate your personal offer link.",
    mobileNumber: "Mobile number",
    submit: "Continue",
    submitting: "Getting your link…",
    agreeLabel: "I agree to the Terms & Conditions and Privacy Policy",
    /** The agreement sentence, split around its two links. */
    agree: { before: "I agree to the ", between: " and ", privacy: "Privacy Policy.", after: "" },
    note: "Your number is only used to generate your personal sharing link.",
    phoneRequired: "Enter your mobile number",
    phoneInvalid: "Enter a valid 11-digit mobile number",
    termsRequired: "Please accept the Terms & Conditions",
    /** Second step, when login needs an SMS code. */
    otp: {
      title: "Enter the code",
      sentTo: (phone: string) => `We sent a 6-digit code by SMS to ${phone}.`,
      codeLabel: "6-digit code",
      verify: "Verify",
      verifying: "Checking…",
      resend: "Send the code again",
      resending: "Sending…",
      resendIn: (seconds: string) => `Send again in ${seconds}s`,
      resent: "A new code is on its way.",
      changeNumber: "Change number",
      codeRequired: "Enter the 6-digit code",
      wrongCode: (left: string) => `That code is not right. Tries left: ${left}.`,
    },
  },
  hero: {
    featured: "Featured",
    slideOf: (index: string, total: string) => `${index} of ${total}`,
    showBanner: (index: string) => `Show banner ${index}`,
    peopleSharingToday: (count: string) => `${count} people sharing today`,
  },
  howItWorks: {
    title: "Share Offers, Win Prizes",
    subtitle: "Three simple steps. That's it.",
    /** Two lines per step: choose, share, win. */
    steps: [
      ["Choose", "an offer"],
      ["Share with", "your friends"],
      ["Win", "Prizes"],
    ],
  },
  offers: {
    title: "Share to win",
    subtitle: "Pick an offer your friends will love.",
    liveCount: (count: number, formatted: string) =>
      `${formatted} live ${pluralize(count, "offer")}`,
    empty: "No live offers right now. Check back soon!",
    loading: "Loading offers…",
    detailsButton: "Offer Details",
    detailsHeading: "Offer details",
    /** Follows the bold number of opens. */
    openedYourLink: (count: number) => `${pluralize(count, "person", "people")} opened your link`,
    copyLink: "Copy Link",
    copied: "Copied!",
    share: "Share Offer",
    bannerAlt: (merchant: string) => `${merchant} offer banner`,
  },
  prize: {
    topSharerWins: "Top sharer wins",
    rank: (rank: string) => `Rank #${rank}`,
    bannerAlt: (prize: string) => `Top sharer wins ${prize}`,
  },
  activity: {
    title: "Your Sharing Activity",
    subtitle: "A quick look at this campaign.",
    listLabel: "Friends who opened your links, per offer",
    friends: (count: number, formatted: string) => `${formatted} ${pluralize(count, "friend")}`,
    openedYourLink: "Opened your link",
  },
  share: {
    title: "Your Personal Share Link",
    copyLinkLabel: "Copy link",
    generating: "Generating your link…",
    unavailable: "Link unavailable",
    retry: "Retry",
    copiedReady: "Copied! Your link is ready to share.",
    shareNow: "Share Now",
    /** Two lines. */
    note: ["Anyone opening this link will be", "counted toward your share progress."],
  },
  terms: {
    title: "Terms & Conditions",
    comingSoon: "Terms & Conditions will be published soon.",
  },
  modal: {
    close: "Close",
  },
  landing: {
    sharedWithYou: "Your friend shared this offer with you",
    logoAlt: (merchant: string) => `${merchant} logo`,
    knowMore: "Know more on offer finder",
    shareAndWin: "SHARE & WIN",
    ended: "This campaign has ended — new offers are waiting on our website.",
    shareToo: "Share this offer too. More shares, better chance.",
    seeLiveOffers: "See live offers",
    visitWebsite: "Visit Our Website",
    startsOnWebsite: "Sharing starts on our website.",
    loading: "Loading offer…",
    notFoundTitle: "This link doesn't work",
    notFoundBody: "It may be mistyped or no longer available.",
  },
  homeError: {
    title: "We couldn't load the offers",
    body: "Please check your connection and try again.",
    retry: "Try again",
  },
  footer: {
    tagline: "Share responsibly. Rewards make every good deal better.",
    rights: (year: string, owner: string) => `© ${year} ${owner}. All rights reserved.`,
  },
  errors: {
    generic: "Something went wrong. Please try again.",
    network: "Can't reach the server. Check your connection and try again.",
    /** Keyed by the API's error code. */
    byCode: {
      TOO_MANY_REQUESTS: "Too many attempts. Please wait a few minutes and try again.",
      CAMPAIGN_NOT_LIVE: "This offer is not running right now.",
      UNAUTHORIZED: "Your session has expired. Please log in again.",
      OTP_INVALID: "That code is not right. Check the SMS and try again.",
      OTP_EXPIRED: "This code has expired. Ask for a new one.",
      OTP_RESEND_WAIT: "A code was just sent. Please wait a moment before asking again.",
      SMS_SEND_FAILED: "We couldn't send the code right now. Please try again.",
    } as Record<string, string>,
  },
};

export type Dictionary = typeof en;
