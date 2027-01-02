import type { PROVISIONING_EVENTS } from './provisioning-events.constants';

export type ProvisioningEventType = (typeof PROVISIONING_EVENTS)[number];

/** The server of a deleted workspace may still run and cost money. */
export interface DeprovisionFailure {
  clientId: string;
  providerType: string;
  serverId: string;
  reason: 'provider_unavailable' | 'delete_failed';
}
