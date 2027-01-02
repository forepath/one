/** The server of a deleted workspace may still run and cost money. */
export interface DeprovisionFailure {
  clientId: string;
  providerType: string;
  serverId: string;
  reason: 'provider_unavailable' | 'delete_failed';
}
