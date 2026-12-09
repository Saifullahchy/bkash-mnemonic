/** Bangladesh Standard Time (UTC+6, no DST). Business days follow local time. */
const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Start of the current calendar day in Asia/Dhaka, as a UTC Date. */
export function startOfDhakaDay(now: Date): Date {
  const local = now.getTime() + DHAKA_OFFSET_MS;
  const localMidnight = local - (local % DAY_MS);
  return new Date(localMidnight - DHAKA_OFFSET_MS);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_FULL = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const MONTHS_BN = [
  "জানুয়ারি",
  "ফেব্রুয়ারি",
  "মার্চ",
  "এপ্রিল",
  "মে",
  "জুন",
  "জুলাই",
  "আগস্ট",
  "সেপ্টেম্বর",
  "অক্টোবর",
  "নভেম্বর",
  "ডিসেম্বর",
];
const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
const toBanglaDigits = (value: number) =>
  String(value).replace(/\d/g, (digit) => BN_DIGITS[Number(digit)] ?? digit);
const dhakaParts = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Dhaka",
  year: "numeric",
  month: "numeric",
  day: "numeric",
});

/** Day, month (1-12) and year of a moment in Dhaka time. */
function dhakaDate(date: Date): { day: number; month: number; year: number } {
  const parts = dhakaParts.formatToParts(date);
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return { day: part("day"), month: part("month"), year: part("year") };
}

/**
 * "Valid until 30 Nov" in Bangladesh time, with fixed 3-letter months (ICU's en-GB says
 * "Sept"). This is the label saved on a campaign when the admin leaves "Validity label"
 * empty, and how an automatic label is recognised later; visitors see runsUntilLabel().
 * endAt is exclusive (a campaign ending on 30 Nov ends at 1 Dec 00:00 Dhaka),
 * so the label shows the last moment the campaign is live.
 */
export function validUntilLabel(endAt: Date): string {
  const { day, month } = dhakaDate(new Date(endAt.getTime() - 1));
  return `Valid until ${day} ${MONTHS[month - 1] ?? ""}`;
}

/**
 * What visitors see for an automatic validity label: "Runs until 30 November 2026", or
 * "চলবে ৩০ নভেম্বর ২০২৬ পর্যন্ত" in Bangla (own month table, so the result doesn't depend
 * on the server's ICU data). Same last live day as validUntilLabel().
 */
export function runsUntilLabel(endAt: Date, locale: "en" | "bn" = "en"): string {
  const { day, month, year } = dhakaDate(new Date(endAt.getTime() - 1));
  if (locale === "bn") {
    return `চলবে ${toBanglaDigits(day)} ${MONTHS_BN[month - 1] ?? ""} ${toBanglaDigits(year)} পর্যন্ত`;
  }
  return `Runs until ${day} ${MONTHS_FULL[month - 1] ?? ""} ${year}`;
}

const dhakaYmd = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Dhaka",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** "2026-11-23" — the calendar day in Asia/Dhaka (chart buckets). */
export function dhakaDateKey(date: Date): string {
  return dhakaYmd.format(date);
}

const DHAKA_MS = 6 * 60 * 60 * 1000;

/**
 * Next run strictly after `now` at `hour`:00 Asia/Dhaka:
 * daily, weekly (Mondays) or monthly (1st of the month).
 */
export function nextDhakaRun(now: Date, frequency: "daily" | "weekly" | "monthly", hour = 9): Date {
  const local = new Date(now.getTime() + DHAKA_MS); // shift so UTC getters read Dhaka wall-clock
  const at = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d, hour) - DHAKA_MS);
  const y = local.getUTCFullYear();
  const m = local.getUTCMonth();
  const d = local.getUTCDate();

  if (frequency === "monthly") {
    const thisMonth = at(y, m, 1);
    return thisMonth > now ? thisMonth : at(y, m + 1, 1);
  }
  if (frequency === "weekly") {
    const daysUntilMonday = (8 - local.getUTCDay()) % 7; // 0 when today is Monday
    const candidate = at(y, m, d + daysUntilMonday);
    return candidate > now ? candidate : at(y, m, d + daysUntilMonday + 7);
  }
  const today = at(y, m, d);
  return today > now ? today : at(y, m, d + 1);
}
