export const HOUR_MS = 60 * 60_000;
export const DAY_MS = 24 * HOUR_MS;

/** Registrars report the expiry by the day; an order started a little earlier or later. */
const TOLERANCE_MS = 3 * DAY_MS;

export interface DomainContract {
  /** The subscription is running, whether it was cancelled or not. */
  running: boolean;
  /** End of a cancelled subscription. */
  endsAt: Date | null;
}

/** Whether the customer has the domain beyond its expiry date, so it has to be renewed. */
export function isContractedAfter(contract: DomainContract, expiresAt: Date): boolean {
  return contract.running && (!contract.endsAt || contract.endsAt.getTime() > expiresAt.getTime() + TOLERANCE_MS);
}

/**
 * Whether a renewal is what the next subscription period pays: it extended a term that ends with the running period
 * or later.
 */
export function isPaidByNextPeriod(renewedUntil: Date | null, currentPeriodEnd: Date | null | undefined): boolean {
  if (!renewedUntil || !currentPeriodEnd) return false;

  const previousExpiry = new Date(renewedUntil);

  previousExpiry.setUTCFullYear(previousExpiry.getUTCFullYear() - 1);

  return previousExpiry.getTime() >= currentPeriodEnd.getTime() - TOLERANCE_MS;
}

/** Whether a new expiry date means that a year was added, not only that a date was reported more precisely. */
export function isRenewal(before: Date | null, after: Date | null | undefined): after is Date {
  return !!before && !!after && after.getTime() - before.getTime() > 300 * DAY_MS;
}
