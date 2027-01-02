import { type DataSource, In } from 'typeorm';

import { SubscriptionItemEntity } from '../../entities/subscription-item.entity';

/** Names that customers gave their services, joined per subscription. */
export async function findServiceNames(
  dataSource: DataSource,
  subscriptionIds: string[],
): Promise<ReadonlyMap<string, string>> {
  if (subscriptionIds.length === 0) return new Map();

  const rows = await dataSource
    .getRepository(SubscriptionItemEntity)
    .find({ where: { subscriptionId: In(subscriptionIds) }, select: { subscriptionId: true, displayName: true } });
  const names = new Map<string, string>();

  for (const { subscriptionId, displayName } of rows) {
    const name = displayName?.trim();

    if (name) names.set(subscriptionId, [names.get(subscriptionId), name].filter(Boolean).join(' '));
  }

  return names;
}
