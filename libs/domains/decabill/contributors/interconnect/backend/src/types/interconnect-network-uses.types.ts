import { type InterconnectNetworkUsePort } from '@decabill/interconnect-api';

export interface InterconnectNetworkUseInput {
  networkId: string;
  moduleKey: string;
  ref: string;
  label: string;
  memberIds: string[];
  ports: InterconnectNetworkUsePort[];
}
