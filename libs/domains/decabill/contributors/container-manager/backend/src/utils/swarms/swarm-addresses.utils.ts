function range(cidr: string): [number, number] | null {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?:\/(\d{1,2}))?$/.exec(cidr.trim());

  if (!match) return null;

  const octets = match.slice(1, 5).map(Number);
  const prefix = match[5] === undefined ? 32 : Number(match[5]);

  if (octets.some((octet) => octet > 255) || prefix > 32) return null;

  const size = 2 ** (32 - prefix);
  const value = octets.reduce((sum, octet) => sum * 256 + octet, 0);
  const start = Math.floor(value / size) * size;

  return [start, start + size - 1];
}

export function ipv4Overlap(a: string, b: string): boolean {
  const left = range(a);
  const right = range(b);

  return !!left && !!right && left[0] <= right[1] && right[0] <= left[1];
}

/** First free /16 for the overlay networks of a swarm (256 networks of 254 addresses). */
export function chooseAddressPool(used: readonly string[]): string | null {
  const octets = Array.from({ length: 256 }, (_, index) => (index + 210) % 256);
  const candidates = [
    ...octets.map((octet) => `10.${octet}.0.0/16`),
    ...Array.from({ length: 16 }, (_, index) => `172.${31 - index}.0.0/16`),
  ];

  return candidates.find((candidate) => !used.some((entry) => ipv4Overlap(entry, candidate))) ?? null;
}
