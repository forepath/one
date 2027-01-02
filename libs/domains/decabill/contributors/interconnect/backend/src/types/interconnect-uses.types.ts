import type { InterconnectNetworkUsePort } from '@decabill/interconnect-api';

export type UseState = { networkId: string; label: string; memberIds: string[]; ports: InterconnectNetworkUsePort[] };
