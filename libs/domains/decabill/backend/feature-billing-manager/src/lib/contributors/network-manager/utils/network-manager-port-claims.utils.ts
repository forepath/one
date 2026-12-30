/**
 * Ports of a server that add-on modules use on the host (published ports of applications, WireGuard links of
 * Interconnect, ...). Modules register a source at module init and ask for the claims of the others before they take a
 * port, without importing each other. Process-wide, one source per module.
 */

export interface HostPortClaim {
  /** Missing: TCP and UDP. */
  protocol?: 'tcp' | 'udp';
  from: number;
  to: number;
  /** What uses the port, shown to users (`Interconnect`, name of an application). */
  label: string;
}

/** Claims of one module on a server (subscription item), read from the module's own records. */
export type HostPortClaimSource = (itemId: string) => Promise<HostPortClaim[]>;

const MODULE_KEY_PATTERN = /^[a-z][a-z0-9-]{0,63}$/;
const sources = new Map<string, HostPortClaimSource>();

export function registerHostPortClaims(module: string, source: HostPortClaimSource): void {
  if (!MODULE_KEY_PATTERN.test(module)) {
    throw new Error(`Invalid port claim module: ${module}`);
  }

  sources.set(module, source);
}

/** Ports the other modules use on a server (`module`: the asking module, left out). */
export async function hostPortClaimsOfOthers(module: string, itemId: string): Promise<HostPortClaim[]> {
  const others = [...sources].filter(([key]) => key !== module);

  return (await Promise.all(others.map(async ([, source]) => await source(itemId)))).flat();
}

/** First claim that meets the ports `from` to `to` of a protocol (missing: both). */
export function findHostPortClaim(
  claims: readonly HostPortClaim[],
  wanted: Omit<HostPortClaim, 'label'>,
): HostPortClaim | undefined {
  return claims.find(
    (claim) =>
      (!claim.protocol || !wanted.protocol || claim.protocol === wanted.protocol) &&
      claim.from <= wanted.to &&
      wanted.from <= claim.to,
  );
}

/** Tests only. */
export function clearHostPortClaims(): void {
  sources.clear();
}
