import type { PortClaim } from './port-claims.types';

/** The first claim that gets in the way of the wanted ports, or `null` when they are free. */
export function findPortClaim(claims: readonly PortClaim[], wanted: Omit<PortClaim, 'label'>): PortClaim | null {
  const sameProtocol = ({ protocol }: PortClaim): boolean =>
    protocol === undefined || wanted.protocol === undefined || protocol === wanted.protocol;
  const overlaps = ({ from, to }: PortClaim): boolean => Math.max(from, wanted.from) <= Math.min(to, wanted.to);

  return claims.find((claim) => sameProtocol(claim) && overlaps(claim)) ?? null;
}
