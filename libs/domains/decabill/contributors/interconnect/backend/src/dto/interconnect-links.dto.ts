import { IsBoolean, IsIn, IsIP, IsOptional, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';

import { MAX_INTERCONNECT_ENDPOINT_PIN_LENGTH } from '../constants/interconnect-limits.constants';
import { INTERCONNECT_TRANSPORTS, INTERCONNECT_UNDERLAYS } from '../constants/interconnect-model.constants';
import { WIREGUARD_KEY_PATTERN } from '../constants/interconnect-patterns.constants';
import type {
  InterconnectLinkStatus,
  InterconnectTransport,
  InterconnectUnderlay,
} from '../types/interconnect-model.types';

export interface InterconnectLinkDto {
  id: string;
  networkId: string;
  peeringId: string | null;
  /** Null on a peering link for the other customer's end (not shown to this side). */
  memberAId: string | null;
  memberBId: string | null;
  transport: InterconnectTransport;
  transportPinned: boolean;
  underlay: InterconnectUnderlay;
  underlayPinned: boolean;
  endpointA: string | null;
  endpointB: string | null;
  /** Underlay address pinned for side A / B (null: automatic; null for the other customer's end of a peering link). */
  endpointPinA: string | null;
  endpointPinB: string | null;
  portA: number | null;
  portB: number | null;
  interfaceName: string;
  vni: number | null;
  pskEnabled: boolean;
  /** GRE, gretap and VXLAN carry traffic unencrypted over the underlay. */
  unencrypted: boolean;
  status: InterconnectLinkStatus;
  lastHandshakeAt: string | null;
  rxBytes: number;
  txBytes: number;
  lastCollectedAt: string | null;
  /**
   * Peering link seen from the accepting side: it is managed by the inviting side (or an administrator), changes are
   * refused with 403 `INTERCONNECT_PEERING_LINK_READ_ONLY`.
   */
  readOnly: boolean;
}

/** An underlay address a link end can use (cached host state, no host call). */
export interface InterconnectEndpointCandidateDto {
  address: string;
  family: 'ipv4' | 'ipv6';
  kind: 'public' | 'private';
  /** Interface of a private network (null: public address). */
  interface: string | null;
  /** The private network (null: public address). */
  cidr: string | null;
}

/** Endpoint candidates per link end (empty for external devices and the other customer's end of a peering link). */
export interface InterconnectLinkEndpointCandidatesDto {
  a: InterconnectEndpointCandidateDto[];
  b: InterconnectEndpointCandidateDto[];
}

export class InterconnectLinkUpdateDto {
  /** Pins the transport of this link (servers only); null follows the network again. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsIn([...INTERCONNECT_TRANSPORTS])
  transport?: InterconnectTransport | null;

  /** Pins the underlay; null chooses again (private when both ends share a private network). */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsIn([...INTERCONNECT_UNDERLAYS])
  underlay?: InterconnectUnderlay | null;

  @IsOptional()
  @IsBoolean()
  pskEnabled?: boolean;

  /**
   * Pins the underlay address of side A / B (server ends only, one of the link's endpoint candidates); null or an empty
   * string chooses automatically again. Overrides the underlay pin.
   */
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsString()
  @MaxLength(MAX_INTERCONNECT_ENDPOINT_PIN_LENGTH)
  @IsIP()
  endpointA?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsString()
  @MaxLength(MAX_INTERCONNECT_ENDPOINT_PIN_LENGTH)
  @IsIP()
  endpointB?: string | null;
}

export class InterconnectPskRotateDto {
  /** Required when one end is an external device: the key generated in the browser (never stored). */
  @IsOptional()
  @IsString()
  @Matches(WIREGUARD_KEY_PATTERN, { message: 'presharedKey must be a WireGuard key' })
  presharedKey?: string;
}
