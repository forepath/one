import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

import {
  MAX_INTERCONNECT_DESCRIPTION_LENGTH,
  MAX_INTERCONNECT_NETWORK_NAME_LENGTH,
} from '../constants/interconnect-limits.constants';
import { INTERCONNECT_POLICY_DEFAULTS, INTERCONNECT_TRANSPORTS } from '../constants/interconnect-model.constants';
import { CIDR_LIKE } from '../constants/interconnect-patterns.constants';
import type {
  InterconnectChangeStatus,
  InterconnectNetworkMode,
  InterconnectPolicyDefault,
  InterconnectTransport,
} from '../types/interconnect-model.types';
import type { InterconnectWarning } from '../types/interconnect-warnings.types';

import type { InterconnectLinkDto } from './interconnect-links.dto';
import type { InterconnectMemberDto } from './interconnect-members.dto';
import type { InterconnectNetworkUseDto } from './interconnect-policy.dto';
import type { InterconnectSubnetDto } from './interconnect-subnets.dto';

export interface InterconnectLimitsDto {
  maxNetworks: number;
  maxMembersPerNetwork: number;
  maxExternalMembersPerNetwork: number;
  maxLinksPerMember: number;
  maxSubnetsPerMember: number;
  maxPeeringsPerNetwork: number;
  dynamicRoutingEnabled: boolean;
  peeringEnabled: boolean;
}

export interface InterconnectNetworkDto {
  id: string;
  /** Owner (customer) of the network. */
  userId: string;
  name: string;
  description: string;
  ipv4Cidr: string;
  ipv6Cidr: string | null;
  mode: InterconnectNetworkMode;
  defaultTransport: InterconnectTransport;
  mtu: number | null;
  defaultPolicy: InterconnectPolicyDefault;
  asn: number | null;
  ospfArea: string;
  bfd: boolean;
  memberCount: number;
  externalMemberCount: number;
  linkCount: number;
  linksUp: number;
  peeringCount: number;
  /** Customer changes are refused (catalog add-on access `read`); always false for admins. */
  readOnly: boolean;
  /** The customer has no service with Interconnect yet: only the network itself can be changed; false for admins. */
  serviceRequired: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface InterconnectNetworkListDto {
  items: InterconnectNetworkDto[];
  total: number;
  readOnly: boolean;
  /** The customer has no service with Interconnect yet: only the network itself can be changed; false for admins. */
  serviceRequired: boolean;
  limits: InterconnectLimitsDto;
}

export interface InterconnectNetworkDetailDto extends InterconnectNetworkDto {
  members: InterconnectMemberDto[];
  links: InterconnectLinkDto[];
  subnets: InterconnectSubnetDto[];
  /** What other add-ons run on the network: it cannot be deleted and these members cannot leave. */
  uses: InterconnectNetworkUseDto[];
  /** Topology hints (e.g. external members without a hub or gateway). */
  warnings: InterconnectWarning[];
}

export interface InterconnectChangeDto {
  id: string;
  networkId: string | null;
  memberId: string | null;
  kind: string;
  status: InterconnectChangeStatus;
  details: Record<string, unknown>;
  error: string | null;
  asAdmin: boolean;
  createdAt: string;
}

/** A service of the network owner that can join a network (Interconnect active, server created). */
export interface InterconnectJoinableServiceDto {
  subscriptionId: string;
  itemId: string;
  subscriptionNumber: string;
  hostname: string | null;
  /** Display name of the service, else the plan name. */
  name: string | null;
  planName: string | null;
  providerReference?: string;
  osImage?: string;
  suspended: boolean;
  /** Networks the service is a member of already. */
  memberships: string[];
}

export interface InterconnectAdminNetworkListDto {
  items: InterconnectNetworkDto[];
  total: number;
}

export class InterconnectNetworkCreateDto {
  @IsString()
  @MaxLength(MAX_INTERCONNECT_NETWORK_NAME_LENGTH)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(MAX_INTERCONNECT_DESCRIPTION_LENGTH)
  description?: string;

  @IsOptional()
  @IsIn([...INTERCONNECT_TRANSPORTS])
  defaultTransport?: InterconnectTransport;

  @IsOptional()
  @IsIn([...INTERCONNECT_POLICY_DEFAULTS])
  defaultPolicy?: InterconnectPolicyDefault;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(1280)
  @Max(9000)
  mtu?: number | null;

  /** Custom IPv4 overlay (default: allocated from the overlay pool). */
  @IsOptional()
  @IsString()
  @Matches(CIDR_LIKE)
  @MaxLength(43)
  ipv4Cidr?: string;

  /** IPv6 overlay from the tenant's ULA (default: the setting). */
  @IsOptional()
  @IsBoolean()
  ipv6?: boolean;
}

export class InterconnectNetworkUpdateDto {
  @IsOptional()
  @IsString()
  @MaxLength(MAX_INTERCONNECT_NETWORK_NAME_LENGTH)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(MAX_INTERCONNECT_DESCRIPTION_LENGTH)
  description?: string;

  @IsOptional()
  @IsIn([...INTERCONNECT_TRANSPORTS])
  defaultTransport?: InterconnectTransport;

  @IsOptional()
  @IsIn([...INTERCONNECT_POLICY_DEFAULTS])
  defaultPolicy?: InterconnectPolicyDefault;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(1280)
  @Max(9000)
  mtu?: number | null;
}

export class InterconnectAdminNetworkQueryDto {
  @IsOptional()
  @IsUUID('4')
  userId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}

export class InterconnectAdminJoinableServicesQueryDto {
  @IsUUID('4')
  userId!: string;
}
