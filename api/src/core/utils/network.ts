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

/** A parsed address range: one address, or a CIDR block like "203.0.113.0/24". */
export interface IpRange {
  version: 4 | 6;
  /** Network address with the host bits cleared. */
  base: bigint;
  /** Prefix length. */
  bits: number;
  /** Canonical text: the same range always reads the same. */
  text: string;
}

function toBigInt(address: string, version: 4 | 6): bigint {
  if (version === 4) {
    return address.split(".").reduce((sum, part) => (sum << 8n) | BigInt(Number(part)), 0n);
  }
  return expandIpv6(address).reduce((sum, group) => (sum << 16n) | BigInt(`0x${group}`), 0n);
}

function fromBigInt(value: bigint, version: 4 | 6): string {
  if (version === 4) {
    return [24n, 16n, 8n, 0n].map((shift) => ((value >> shift) & 0xffn).toString()).join(".");
  }
  return Array.from({ length: 8 }, (_, i) =>
    ((value >> BigInt(16 * (7 - i))) & 0xffffn).toString(16),
  ).join(":");
}

const mask = (bits: number, width: number): bigint =>
  bits === 0 ? 0n : ((1n << BigInt(bits)) - 1n) << BigInt(width - bits);

/** Parses "203.0.113.7", "203.0.113.0/24", "2001:db8::/48"…; null when it is not one. */
export function parseIpRange(input: string): IpRange | null {
  const [rawAddress = "", rawBits, extra] = input.trim().split("/");
  if (extra !== undefined) return null;
  const address = normalizeIp(rawAddress);
  const version = isIP(address);
  if (version !== 4 && version !== 6) return null;
  const width = version === 4 ? 32 : 128;
  if (rawBits !== undefined && !/^\d{1,3}$/.test(rawBits)) return null;
  const bits = rawBits === undefined ? width : Number(rawBits);
  if (bits > width) return null;
  const base = toBigInt(address, version) & mask(bits, width);
  const text = fromBigInt(base, version) + (bits === width ? "" : `/${bits}`);
  return { version, base, bits, text };
}

/** True when `ip` is inside `range`. An IPv4 range never contains an IPv6 address. */
export function rangeContains(range: IpRange, ip: string): boolean {
  const address = normalizeIp(ip);
  if (isIP(address) !== range.version) return false;
  const width = range.version === 4 ? 32 : 128;
  return (toBigInt(address, range.version) & mask(range.bits, width)) === range.base;
}
