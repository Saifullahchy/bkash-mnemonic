import { isIP } from "node:net";

/** "::ffff:203.0.113.7" (IPv4 seen through an IPv6 socket) -> "203.0.113.7". */
export function normalizeIp(ip: string): string {
  const trimmed = ip.trim().toLowerCase();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(trimmed);
  return mapped ? mapped[1]! : trimmed;
}

/** All eight groups of an IPv6 address, without "::" shorthand or leading zeros. */
function expandIpv6(ip: string): string[] {
  const [head = "", tail] = ip.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const missing = tail === undefined ? 0 : Math.max(0, 8 - left.length - right.length);
  return [...left, ...Array<string>(missing).fill("0"), ...right].map(
    (group) => group.replace(/^0+(?=.)/, "") || "0",
  );
}

/**
 * The network an address belongs to, for "is this the same place as before?".
 * IPv4: the address itself. IPv6: its /64, because devices rotate the other half
 * every few hours (privacy addresses) without having moved anywhere.
 * Empty for anything that is not an IP address.
 */
export function networkKey(ip: string): string {
  const address = normalizeIp(ip);
  const version = isIP(address);
  if (version === 4) return address;
  if (version === 6) return `${expandIpv6(address).slice(0, 4).join(":")}::/64`;
  return "";
}
