import { ArrayMaxSize, IsArray, IsString, IsUUID, Matches, MaxLength } from 'class-validator';

import { MAX_INTERCONNECT_PEERING_PREFIXES } from '../constants/interconnect-limits.constants';
import type { InterconnectPeeringStatus } from '../types/interconnect-model.types';

export interface InterconnectPeeringDto {
  id: string;
  status: InterconnectPeeringStatus;
  /** Side of the requested network: `a` created the invitation, `b` accepted it. */
  side: 'a' | 'b';
  networkId: string;
  gatewayMemberId: string | null;
  /** Prefixes of this network the other side may reach (effective). */
  prefixes: string[];
  /** This side's prefix proposal awaiting the other side's confirmation (null: none). */
  pendingPrefixes: string[] | null;
  /**
   * The other side: only its network name, the prefixes it shares and its proposal awaiting this side's confirmation
   * (`confirm-prefixes` / `reject-prefixes`).
   */
  remote: { networkName: string; prefixes: string[]; pendingPrefixes: string[] | null } | null;
  expiresAt: string | null;
  linkId: string | null;
  createdAt: string;
}

export interface InterconnectPeeringInvitationDto extends InterconnectPeeringDto {
  /** Single-use invitation token; shown once, only its SHA-256 hash is stored. */
  token: string;
}

export class InterconnectPeeringCreateDto {
  @IsUUID('4')
  gatewayMemberId!: string;

  @IsArray()
  @ArrayMaxSize(MAX_INTERCONNECT_PEERING_PREFIXES)
  @IsString({ each: true })
  @MaxLength(43, { each: true })
  prefixes!: string[];
}

export class InterconnectPeeringAcceptDto {
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{32,128}$/)
  token!: string;

  @IsUUID('4')
  networkId!: string;

  @IsUUID('4')
  gatewayMemberId!: string;

  @IsArray()
  @ArrayMaxSize(MAX_INTERCONNECT_PEERING_PREFIXES)
  @IsString({ each: true })
  @MaxLength(43, { each: true })
  prefixes!: string[];
}

export class InterconnectPeeringUpdateDto {
  @IsArray()
  @ArrayMaxSize(MAX_INTERCONNECT_PEERING_PREFIXES)
  @IsString({ each: true })
  @MaxLength(43, { each: true })
  prefixes!: string[];
}
