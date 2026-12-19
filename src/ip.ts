import { isIPv4 } from 'node:net';

function toInt(ip: string): number {
  return ip.split('.').reduce((n, part) => (n << 8) + Number(part), 0) >>> 0;
}

/** True when an IPv4 address (or IPv4-mapped IPv6 like ::ffff:1.2.3.4) is inside one of the CIDR ranges. */
export function ipAllowed(ip: string | undefined, cidrs: string[]): boolean {
  if (!ip) return false;
  const v4 = ip.startsWith('::ffff:') ? ip.slice(7) : ip;
  if (!isIPv4(v4)) return false;
  const addr = toInt(v4);
  return cidrs.some(cidr => {
    const [base, bitsText] = cidr.split('/');
    const bits = Number(bitsText ?? 32);
    if (!base || !isIPv4(base) || bits < 0 || bits > 32) return false;
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
    return (addr & mask) === (toInt(base) & mask);
  });
}
