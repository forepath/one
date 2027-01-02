import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

import { MAX_INTERCONNECT_BGP_PASSWORD_LENGTH } from '../constants/interconnect-limits.constants';
import { INTERCONNECT_NETWORK_MODES } from '../constants/interconnect-model.constants';
import type { InterconnectNetworkMode } from '../types/interconnect-model.types';

export interface InterconnectBgpPeerDto {
  id: string;
  memberId: string;
  peerAddress: string;
  peerAsn: number;
  /** A password was relayed to the gateway (it is never stored or shown). */
  passwordSet: boolean;
  bfd: boolean;
  description: string;
}

export interface InterconnectRoutingDto {
  mode: InterconnectNetworkMode;
  asn: number | null;
  ospfArea: string;
  bfd: boolean;
  dynamicRoutingEnabled: boolean;
  bgpPeers: InterconnectBgpPeerDto[];
}

export class InterconnectRoutingUpdateDto {
  @IsOptional()
  @IsIn([...INTERCONNECT_NETWORK_MODES])
  mode?: InterconnectNetworkMode;

  @IsOptional()
  @IsString()
  @MaxLength(15)
  ospfArea?: string;

  @IsOptional()
  @IsBoolean()
  bfd?: boolean;
}

export class InterconnectBgpPeerCreateDto {
  @IsUUID('4')
  memberId!: string;

  @IsString()
  @MaxLength(39)
  peerAddress!: string;

  @IsInt()
  @Min(1)
  @Max(4_294_967_294)
  peerAsn!: number;

  @IsOptional()
  @IsBoolean()
  bfd?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  description?: string;

  /** Transit only: relayed to the gateway once, never stored. */
  @IsOptional()
  @IsString()
  @MaxLength(MAX_INTERCONNECT_BGP_PASSWORD_LENGTH)
  password?: string;
}

export class InterconnectBgpPeerUpdateDto {
  @IsOptional()
  @IsBoolean()
  bfd?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  description?: string;

  /** New password (transit only); an empty string removes it. */
  @IsOptional()
  @IsString()
  @MaxLength(MAX_INTERCONNECT_BGP_PASSWORD_LENGTH)
  password?: string;
}
