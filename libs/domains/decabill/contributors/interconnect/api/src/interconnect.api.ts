import type {
  InterconnectCaller,
  InterconnectMemberInfo,
  InterconnectNetworkInfo,
  InterconnectNetworkUse,
} from './types/interconnect-api.types';

/**
 * What other add-ons can ask of Interconnect. Nothing here checks who asks, except where a caller is passed: the
 * calling add-on authorizes its own users.
 */
export interface InterconnectApi {
  /** Networks of a customer. */
  listNetworks(userId: string): Promise<InterconnectNetworkInfo[]>;
  listNetworksByIds(networkIds: readonly string[]): Promise<InterconnectNetworkInfo[]>;
  /** Servers of the networks, without external devices. */
  serverMembers(networkIds: readonly string[]): Promise<InterconnectMemberInfo[]>;
  /** Whether the customer may add servers to networks: not read-only, and Interconnect is active somewhere. */
  canAddMembers(userId: string): Promise<boolean>;
  /** Adds a server to a network unless it is a member already, with every check that customers have. */
  ensureMember(
    networkId: string,
    target: { subscriptionId: string; itemId: string },
    caller: InterconnectCaller,
  ): Promise<void>;
  /** Smallest MTU of the links of a network: what fits between any two of its servers. */
  effectiveMtu(networkId: string): Promise<number>;
  /** Ranges nothing else may use: the overlay pool, every network of the tenant, announced and peered subnets. */
  reservedCidrs(networkId: string): Promise<string[]>;
  /**
   * Records or updates what the add-on runs on a network and opens its ports between the given members. The network
   * stays as long as it is used. The servers take the change over in the background: ask {@link membersWithPolicy}
   * before relying on it.
   */
  setUse(use: InterconnectNetworkUse): Promise<void>;
  removeUse(module: string, ref: string): Promise<void>;
  /** Those of the servers that run the current traffic rules of their networks, from their last confirmed change. */
  membersWithPolicy(members: ReadonlyArray<{ memberId: string; itemId: string }>): Promise<Set<string>>;
}
