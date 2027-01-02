import type { InterconnectNetworkMode } from '../types/interconnect-model.types';
import type { InterconnectWarning } from '../types/interconnect-warnings.types';

import type { InterconnectLinkDto } from './interconnect-links.dto';
import type { InterconnectMemberDto } from './interconnect-members.dto';

export interface InterconnectServiceMembershipDto {
  member: InterconnectMemberDto;
  network: { id: string; name: string; ipv4Cidr: string; ipv6Cidr: string | null; mode: InterconnectNetworkMode };
}

export interface InterconnectServiceOverviewDto {
  subscriptionId: string;
  itemId: string;
  toolingInstalled: boolean;
  toolingBusy: boolean;
  /** Readiness of the required Network Manager on this service. */
  networkManagerReadiness: 'ready' | 'pending' | 'failed';
  publicKey: string | null;
  wireguardAvailable: boolean;
  frrInstalled: boolean;
  dockerDetected: boolean;
  readOnly: boolean;
  memberships: InterconnectServiceMembershipDto[];
  links: InterconnectLinkDto[];
  lastCollectedAt: string | null;
  lastReconciledAt: string | null;
  error: string | null;
  warnings: InterconnectWarning[];
}

export interface InterconnectActionResultDto {
  /** The host work was queued (reconciled in the background). */
  queued: boolean;
}
