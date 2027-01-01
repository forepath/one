import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsIP,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

import {
  INTERCONNECT_MEMBER_ROLES,
  INTERCONNECT_NETWORK_MODES,
  INTERCONNECT_POLICY_ACTIONS,
  INTERCONNECT_POLICY_DEFAULTS,
  INTERCONNECT_POLICY_ENDPOINT_KINDS,
  INTERCONNECT_POLICY_PROTOCOLS,
  INTERCONNECT_TRANSPORTS,
  INTERCONNECT_UNDERLAYS,
  MAX_INTERCONNECT_BGP_PASSWORD_LENGTH,
  MAX_INTERCONNECT_DESCRIPTION_LENGTH,
  MAX_INTERCONNECT_ENDPOINT_HOST_LENGTH,
  MAX_INTERCONNECT_ENDPOINT_PIN_LENGTH,
  MAX_INTERCONNECT_MEMBER_NAME_LENGTH,
  MAX_INTERCONNECT_NETWORK_NAME_LENGTH,
  MAX_INTERCONNECT_PEERING_PREFIXES,
  MAX_INTERCONNECT_POLICY_COMMENT_LENGTH,
  MAX_INTERCONNECT_POLICY_RULES,
  type InterconnectChangeStatus,
  type InterconnectLinkStatus,
  type InterconnectMemberKind,
  type InterconnectMemberRole,
  type InterconnectMemberStatus,
  type InterconnectNetworkMode,
  type InterconnectPeeringStatus,
  type InterconnectPolicyAction,
  type InterconnectPolicyDefault,
  type InterconnectPolicyEndpointKind,
  type InterconnectPolicyProtocol,
  type InterconnectSubnetSource,
  type InterconnectSyncStatus,
  type InterconnectTransport,
  type InterconnectUnderlay,
} from '../constants/interconnect.constants';
import type { InterconnectWarning } from '../utils/interconnect-warnings.utils';

/** WireGuard key (public key or pre-shared key): base64 of 32 bytes. */
const WIREGUARD_KEY_PATTERN = /^[A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]=$/;
const CIDR_LIKE = /^[0-9a-fA-F:.]+\/\d{1,3}$/;

// ---- responses ----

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

export interface InterconnectSubnetDto {
  id: string;
  networkId: string;
  memberId: string;
  cidr: string;
  metric: number;
  source: InterconnectSubnetSource;
  createdAt: string;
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

export interface InterconnectPolicyRuleDto {
  action: InterconnectPolicyAction;
  protocol: InterconnectPolicyProtocol;
  /** `443`, `1000-2000` or null. */
  port: string | null;
  sourceKind: InterconnectPolicyEndpointKind;
  sourceRef: string | null;
  destinationKind: InterconnectPolicyEndpointKind;
  destinationRef: string | null;
  comment: string;
}

/** Ports another add-on uses in the network: open between its servers, closed for everybody else. */
export interface InterconnectNetworkUseDto {
  /** Add-on (module key). */
  module: string;
  label: string;
  memberIds: string[];
  /** `2377/tcp`. */
  ports: string[];
}

export interface InterconnectPolicyDto {
  defaultPolicy: InterconnectPolicyDefault;
  /** Applied before the rules; cannot be changed here. */
  uses: InterconnectNetworkUseDto[];
  rules: InterconnectPolicyRuleDto[];
}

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

// ---- requests ----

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

export class InterconnectSubnetCreateDto {
  @IsUUID('4')
  memberId!: string;

  @IsString()
  @Matches(CIDR_LIKE)
  @MaxLength(43)
  cidr!: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(65535)
  metric?: number;

  /** `detected`: a private subnet the Network Manager found on the gateway (its interface is forwarded). */
  @IsOptional()
  @IsIn(['manual', 'detected'])
  source?: InterconnectSubnetSource;
}

export class InterconnectSubnetUpdateDto {
  @IsInt()
  @Min(0)
  @Max(65535)
  metric!: number;
}

export class InterconnectPolicyRuleInputDto {
  @IsIn([...INTERCONNECT_POLICY_ACTIONS])
  action!: InterconnectPolicyAction;

  @IsOptional()
  @IsIn([...INTERCONNECT_POLICY_PROTOCOLS])
  protocol?: InterconnectPolicyProtocol;

  @IsOptional()
  @IsString()
  @MaxLength(11)
  port?: string;

  @IsOptional()
  @IsIn([...INTERCONNECT_POLICY_ENDPOINT_KINDS])
  sourceKind?: InterconnectPolicyEndpointKind;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  sourceRef?: string;

  @IsOptional()
  @IsIn([...INTERCONNECT_POLICY_ENDPOINT_KINDS])
  destinationKind?: InterconnectPolicyEndpointKind;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  destinationRef?: string;

  @IsOptional()
  @IsString()
  @MaxLength(MAX_INTERCONNECT_POLICY_COMMENT_LENGTH)
  comment?: string;
}

export class InterconnectPolicyReplaceDto {
  @IsOptional()
  @IsIn([...INTERCONNECT_POLICY_DEFAULTS])
  defaultPolicy?: InterconnectPolicyDefault;

  @IsArray()
  @ArrayMaxSize(MAX_INTERCONNECT_POLICY_RULES)
  @ValidateNested({ each: true })
  @Type(() => InterconnectPolicyRuleInputDto)
  rules!: InterconnectPolicyRuleInputDto[];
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
