import {
  serviceDefaultName,
  type ServiceRecord,
  type SubscriptionRecord,
} from '@forepath/decabill/backend/util-contributor-host';

/** Alias, else plan name or domain, else what identifies the service. */
export function alertServiceName(
  item: ServiceRecord,
  subscription?: Pick<SubscriptionRecord, 'number' | 'plan'> | null,
  planName?: string | null,
): string {
  const source = subscription ?? item.subscription;

  return (
    item.displayName?.trim() ||
    serviceDefaultName(item, planName ?? source?.plan?.name) ||
    item.hostname?.trim() ||
    source?.number ||
    item.id
  ).slice(0, 255);
}
