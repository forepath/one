import type { NetworkTarget } from '../types/network-manager.types';

export function serviceIds(target: NetworkTarget): { subscriptionId: string; itemId: string } {
  return { subscriptionId: target.item.subscriptionId, itemId: target.item.id };
}
