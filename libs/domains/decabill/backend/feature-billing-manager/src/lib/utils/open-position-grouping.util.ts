import type { OpenPositionEntity } from '../entities/open-position.entity';

export interface OpenPositionBillingGroup {
  subscriptionId: string;
  positions: OpenPositionEntity[];
  representative: OpenPositionEntity;
  /** Start of the time the positions cover together; undefined when no position knows it. */
  billFrom?: Date;
  billUntil: Date;
}

/** Groups unbilled positions per subscription: a subscription is charged once for the whole time they cover. */
export function groupOpenPositionsBySubscription(positions: OpenPositionEntity[]): OpenPositionBillingGroup[] {
  const bySubscription = new Map<string, OpenPositionEntity[]>();

  for (const position of positions) {
    const list = bySubscription.get(position.subscriptionId) ?? [];

    list.push(position);
    bySubscription.set(position.subscriptionId, list);
  }

  return Array.from(bySubscription.entries()).map(([subscriptionId, subscriptionPositions]) => {
    const representative = subscriptionPositions.reduce((latest, current) =>
      current.billUntil >= latest.billUntil ? current : latest,
    );

    return {
      subscriptionId,
      positions: subscriptionPositions,
      representative,
      billFrom: earliestBillFrom(subscriptionPositions),
      billUntil: representative.billUntil,
    };
  });
}

/** Earliest start of the given period charges. */
export function earliestBillFrom(positions: Pick<OpenPositionEntity, 'billFrom'>[]): Date | undefined {
  return positions
    .map((position) => position.billFrom)
    .filter((from): from is Date => from != null)
    .reduce<Date | undefined>((earliest, from) => (!earliest || from < earliest ? from : earliest), undefined);
}
