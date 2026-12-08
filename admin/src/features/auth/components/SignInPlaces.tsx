import { Spinner } from "@/components/ui/Spinner";
import { formatDateTime, timeAgo } from "@/lib/formatters";
import type { SignInPlace } from "../api/authApi";

/** "Chrome on macOS" from a user-agent string; good enough to recognise your own devices. */
export function describeDevice(userAgent: string): string {
  if (!userAgent) return "Unknown device";
  const browser = /Edg\//.test(userAgent)
    ? "Edge"
    : /OPR\//.test(userAgent)
      ? "Opera"
      : /Firefox\//.test(userAgent)
        ? "Firefox"
        : /Chrome\//.test(userAgent)
          ? "Chrome"
          : /Safari\//.test(userAgent)
            ? "Safari"
            : "Browser";
  const system = /iPhone|iPad/.test(userAgent)
    ? "iOS"
    : /Android/.test(userAgent)
      ? "Android"
      : /Windows/.test(userAgent)
        ? "Windows"
        : /Mac OS X/.test(userAgent)
          ? "macOS"
          : /Linux/.test(userAgent)
            ? "Linux"
            : "";
  return system ? `${browser} on ${system}` : browser;
}

/** The networks (IP addresses) an account has signed in from, most recent first. */
export function SignInPlaces({
  places,
  loading,
}: {
  places: SignInPlace[] | undefined;
  loading: boolean;
}) {
  if (loading) return <Spinner className="size-5" label="Loading sign-in history" />;
  if (!places) return <p className="text-muted text-sm">Could not load the sign-in history.</p>;
  if (places.length === 0) {
    return <p className="text-muted text-sm">No sign-ins recorded yet.</p>;
  }
  return (
    <ul className="divide-line flex flex-col divide-y">
      {places.map((place) => (
        <li
          key={place.ip}
          className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
        >
          <span className="flex min-w-0 flex-col gap-0.5 leading-[normal]">
            <span className="text-ink flex items-center gap-2 font-mono text-[13px] font-semibold break-all">
              {place.ip}
              {place.current && (
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-sans text-[11px] font-bold whitespace-nowrap text-emerald-700">
                  This network
                </span>
              )}
            </span>
            <span className="text-subtle truncate text-xs" title={place.userAgent}>
              {describeDevice(place.userAgent)} · first seen {formatDateTime(place.firstSeenAt)}
            </span>
          </span>
          <span className="text-muted flex shrink-0 flex-col items-end gap-0.5 text-xs leading-[normal]">
            <span>{timeAgo(place.lastSeenAt)}</span>
            <span className="text-subtle">
              {place.count} sign-in{place.count === 1 ? "" : "s"}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}
