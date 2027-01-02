import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';

import {
  MAX_INTERCONNECT_ENDPOINT_HOST_LENGTH,
  MAX_INTERCONNECT_MEMBER_NAME_LENGTH,
} from '../constants/interconnect-limits.constants';
import { INTERCONNECT_MEMBER_ROLES } from '../constants/interconnect-model.constants';
import { WIREGUARD_KEY_PATTERN } from '../constants/interconnect-patterns.constants';
import type {
  InterconnectMemberKind,
  InterconnectMemberRole,
  InterconnectMemberStatus,
  InterconnectSyncStatus,
} from '../types/interconnect-model.types';
import type { InterconnectWarning } from '../types/interconnect-warnings.types';

export interface InterconnectMemberDto {
  id: string;
  networkId: string;
  kind: InterconnectMemberKind;
  role: InterconnectMemberRole;
  name: string;
  subscriptionId: string | null;
  itemId: string | null;
  ipv4Address: string;
  ipv6Address: string | null;
  /** WireGuard public key (never a private key). */
  publicKey: string | null;
  endpointHost: string | null;
  listenPort: number | null;
  status: InterconnectMemberStatus;
  syncStatus: InterconnectSyncStatus;
  error: string | null;
  lastSyncedAt: string | null;
  createdAt: string;
}

export interface InterconnectExternalConfigDto {
  memberId: string;
  networkId: string;
  /** Addresses of the device's interface (`/32`, `/128`). */
  addresses: string[];
  mtu: number;
  peers: {
    memberId: string;
    linkId: string;
    publicKey: string;
    endpoint: string | null;
    allowedIps: string[];
    pskEnabled: boolean;
    keepalive: number;
  }[];
  warnings: InterconnectWarning[];
}

export interface InterconnectExternalMemberResultDto {
  member: InterconnectMemberDto;
  /** Configuration parts without any private key (the browser inserts its own key). */
  config: InterconnectExternalConfigDto;
}

export class InterconnectServerMemberCreateDto {
  @IsUUID('4')
  subscriptionId!: string;

  @IsUUID('4')
  itemId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(MAX_INTERCONNECT_MEMBER_NAME_LENGTH)
  name?: string;

  @IsOptional()
  @IsIn([...INTERCONNECT_MEMBER_ROLES])
  role?: InterconnectMemberRole;
}

export class InterconnectExternalMemberCreateDto {
  @IsString()
  @MaxLength(MAX_INTERCONNECT_MEMBER_NAME_LENGTH)
  name!: string;

  /** Public key of the device (generated in the browser or pasted); a private key is never sent. */
  @IsString()
  @Matches(WIREGUARD_KEY_PATTERN, { message: 'publicKey must be a WireGuard key' })
  publicKey!: string;

  @IsOptional()
  @IsIn(['member'])
  role?: 'member';

  @IsOptional()
  @IsString()
  @MaxLength(MAX_INTERCONNECT_ENDPOINT_HOST_LENGTH)
  endpointHost?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(65535)
  listenPort?: number;

  @IsOptional()
  @IsBoolean()
  pskEnabled?: boolean;

  /** Pre-shared key generated in the browser (transit only: relayed to the servers once, never stored). */
  @IsOptional()
  @IsString()
  @Matches(WIREGUARD_KEY_PATTERN, { message: 'presharedKey must be a WireGuard key' })
  presharedKey?: string;
}

export class InterconnectMemberUpdateDto {
  @IsOptional()
  @IsString()
  @MaxLength(MAX_INTERCONNECT_MEMBER_NAME_LENGTH)
  name?: string;

  @IsOptional()
  @IsIn([...INTERCONNECT_MEMBER_ROLES])
  role?: InterconnectMemberRole;
}
