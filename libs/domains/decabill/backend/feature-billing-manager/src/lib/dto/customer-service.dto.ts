import type { ServiceKind } from '@forepath/decabill/backend/util-contributor-host';

/** One service in the customer's sidebar: names and the last known state, no live provider call. */
export interface CustomerServiceListItemDto {
  itemId: string;
  subscriptionId: string;
  /** Alias set by the customer or an admin; null without one. */
  displayName: string | null;
  /** Plan name, or the domain of a domain service. */
  defaultName: string;
  serviceKind: ServiceKind;
  provisioningStatus: 'pending' | 'active' | 'failed';
  /** The service page exists (active and provisioned). */
  hasDetailPage: boolean;
  suspended: boolean;
  /** Last known state at the provider; null when unknown or for services without a server. */
  serverInfo: { status: string; metadata: { provider?: string } } | null;
}

export interface CustomerServiceListDto {
  items: CustomerServiceListItemDto[];
  total: number;
  limit: number;
  offset: number;
}
