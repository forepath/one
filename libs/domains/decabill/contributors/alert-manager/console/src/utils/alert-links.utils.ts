import type { CustomerTaskRecord } from '@forepath/decabill/frontend/util-contributor-host';

import { ALERTS_TAB_ID } from '../constants/alert-manager.constants';

/** The tab of the service that a task is about. */
export function alertTaskLink({ params }: CustomerTaskRecord): string {
  const [subscriptionId, itemId] = [params['subscriptionId'], params['serviceItemId']].map((id) =>
    encodeURIComponent(String(id ?? '')),
  );

  return subscriptionId && itemId ? `/subscriptions/${subscriptionId}/services/${itemId}/${ALERTS_TAB_ID}` : '/orders';
}
