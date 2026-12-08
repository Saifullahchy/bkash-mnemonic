export const BRAND = {
  name: "Mnemonic",
  copyrightOwner: "bKash",
  copyrightYear: 2026,
} as const;

/** Default link-preview image (Facebook, WhatsApp, X…), used when a page has no image of its own. */
export const OG_IMAGE = { url: "/images/shared/og-image.jpg", width: 1200, height: 400 } as const;

export const PHONE_COUNTRY_CODE = "+88";

/** How long "Copied!" feedback stays visible. */
export const COPY_FEEDBACK_MS = 2500;
