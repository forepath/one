import type { ProvisioningStatus, ServerInfoResponse } from './billing.types';

/** One service of the signed-in customer as the sidebar lists it (`GET /subscriptions/services`). */
export interface CustomerServiceListItem {
  itemId: string;
  subscriptionId: string;
  /** Alias; null without one. */
  displayName: string | null;
  /** Plan name, or the domain of a domain service. */
  defaultName: string;
  serviceKind: 'server' | 'domain';
  provisioningStatus: ProvisioningStatus;
  hasDetailPage: boolean;
  suspended: boolean;
  /** Last known state; null when unknown or for services without a server. */
  serverInfo: Pick<ServerInfoResponse, 'status' | 'metadata'> | null;
}

export interface CustomerServiceList {
  items: CustomerServiceListItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface CustomerServiceListQuery {
  limit?: number;
  offset?: number;
  /** Returns the page with this service instead of `offset`. */
  aroundItemId?: string;
}
