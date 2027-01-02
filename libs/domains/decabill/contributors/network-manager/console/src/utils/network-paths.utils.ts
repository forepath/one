import type { NetworkServiceRef } from '../types/network-presets.types';

/** Routes of the customer, or the ones of the administration. */
function areaPath(apiUrl: string, isAdmin: boolean): string {
  return isAdmin ? `${apiUrl}/admin/billing` : apiUrl;
}

/** Routes of the add-on that do not belong to one service. */
export function addonPath(apiUrl: string, isAdmin: boolean): string {
  return `${areaPath(apiUrl, isAdmin)}/contributor/addon/network-manager`;
}

export function servicePath(apiUrl: string, ref: NetworkServiceRef): string {
  const [subscriptionId, itemId] = [ref.subscriptionId, ref.itemId].map(encodeURIComponent);

  return `${areaPath(apiUrl, ref.adminMode)}/subscriptions/${subscriptionId}/items/${itemId}/network-manager`;
}
