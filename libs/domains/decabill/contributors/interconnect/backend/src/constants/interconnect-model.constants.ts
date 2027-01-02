import type { InterconnectMemberStatus, InterconnectTransport } from '../types/interconnect-model.types';

export const INTERCONNECT_TRANSPORTS = ['wireguard', 'gre', 'gretap', 'vxlan'] as const;

/** Transports without encryption (allowed on every underlay, flagged with a warning). */
export const INTERCONNECT_UNENCRYPTED_TRANSPORTS: readonly InterconnectTransport[] = ['gre', 'gretap', 'vxlan'];

export const INTERCONNECT_NETWORK_MODES = ['static', 'dynamic'] as const;

export const INTERCONNECT_POLICY_DEFAULTS = ['allow', 'deny'] as const;

export const INTERCONNECT_MEMBER_KINDS = ['server', 'external'] as const;

export const INTERCONNECT_MEMBER_ROLES = ['member', 'hub', 'gateway'] as const;

export const INTERCONNECT_MEMBER_STATUSES = [
  'waiting',
  'joining',
  'active',
  'failed',
  'leaving',
  'unreachable',
] as const;

export const INTERCONNECT_SYNC_STATUSES = ['in_sync', 'pending', 'failed'] as const;

export const INTERCONNECT_UNDERLAYS = ['private', 'public'] as const;

export const INTERCONNECT_LINK_STATUSES = ['pending', 'up', 'down', 'unknown'] as const;

export const INTERCONNECT_SUBNET_SOURCES = ['manual', 'detected'] as const;

export const INTERCONNECT_POLICY_ACTIONS = ['allow', 'deny'] as const;

export const INTERCONNECT_POLICY_PROTOCOLS = ['any', 'tcp', 'udp', 'icmp'] as const;

export const INTERCONNECT_POLICY_ENDPOINT_KINDS = ['any', 'member', 'subnet', 'cidr'] as const;

export const INTERCONNECT_PEERING_STATUSES = ['pending', 'active', 'revoked', 'expired'] as const;

export const INTERCONNECT_CHANGE_STATUSES = ['pending', 'applied', 'failed', 'rolled_back'] as const;

/** Members that should become active once the host change is applied. */
export const JOINABLE: readonly InterconnectMemberStatus[] = ['waiting', 'joining', 'failed', 'unreachable'];
