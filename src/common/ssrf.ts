import { BadRequestException } from '@nestjs/common';
import { lookup } from 'dns/promises';
import { isIP } from 'net';

/**
 * SSRF protection for customer-supplied upstream URLs.
 *
 * Without this, a developer could register a route whose upstream points at an
 * internal address (cloud metadata at 169.254.169.254, the database at
 * 127.0.0.1, other 10.x services) and use the gateway as a proxy to reach it.
 * We reject non-http(s) schemes and any host that is — or resolves to — a
 * private / loopback / link-local / reserved address.
 */

export function isBlockedIp(ip: string): boolean {
  const version = isIP(ip);
  if (version === 4) return isBlockedIpv4(ip);
  if (version === 6) return isBlockedIpv6(ip);
  return true; // not a valid IP → treat as unsafe
}

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // "this" network
  if (a === 10) return true; // private 10.0.0.0/8
  if (a === 127) return true; // loopback
  if (a === 169 && b === 254) return true; // link-local incl. cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // private 172.16.0.0/12
  if (a === 192 && b === 168) return true; // private 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isBlockedIpv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === '::1' || lower === '::') return true; // loopback / unspecified
  if (lower.startsWith('fe80')) return true; // link-local
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // unique-local
  const mapped = /^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/.exec(lower);
  if (mapped) return isBlockedIpv4(mapped[1]); // IPv4-mapped IPv6
  return false;
}

/**
 * Throws BadRequestException when `rawUrl` is unsafe to proxy to. When
 * `allowPrivate` is true (local dev/tests), only the scheme is checked.
 */
export async function assertSafeUpstreamUrl(
  rawUrl: string,
  allowPrivate = false,
): Promise<void> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new BadRequestException('Invalid upstream URL');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new BadRequestException('Upstream URL must use http or https');
  }
  if (allowPrivate) return;

  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase(); // strip IPv6 []
  if (host === 'localhost' || host.endsWith('.localhost')) {
    throw new BadRequestException('Upstream host is not allowed');
  }

  if (isIP(host)) {
    if (isBlockedIp(host)) {
      throw new BadRequestException(
        'Upstream host is not allowed (private/internal address)',
      );
    }
    return;
  }

  let addresses: { address: string }[];
  try {
    addresses = await lookup(host, { all: true });
  } catch {
    throw new BadRequestException('Could not resolve upstream host');
  }
  for (const { address } of addresses) {
    if (isBlockedIp(address)) {
      throw new BadRequestException(
        'Upstream host resolves to a private/internal address',
      );
    }
  }
}
