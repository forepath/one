import { CONTAINER_MANAGER_MODULE_KEY } from '@decabill/container-manager-api';
import {
  INTERCONNECT_API,
  type InterconnectApi,
  type InterconnectMemberInfo,
  type InterconnectNetworkInfo,
  type InterconnectNetworkUse,
} from '@decabill/interconnect-api';
import { Inject, Injectable, Optional } from '@nestjs/common';

/** The private networks swarms run in. They come from Interconnect. Without it there are none. */
@Injectable()
export class ContainerSwarmNetworksService {
  constructor(@Optional() @Inject(INTERCONNECT_API) private readonly interconnect?: InterconnectApi) {}

  async listNetworks(userId: string): Promise<InterconnectNetworkInfo[]> {
    return (await this.interconnect?.listNetworks(userId)) ?? [];
  }

  /** Those that still exist. */
  async listNetworksByIds(networkIds: readonly string[]): Promise<InterconnectNetworkInfo[]> {
    return (await this.interconnect?.listNetworksByIds(networkIds)) ?? [];
  }

  /** Servers of the networks. */
  async listMembers(networkIds: readonly string[]): Promise<InterconnectMemberInfo[]> {
    return (await this.interconnect?.serverMembers(networkIds)) ?? [];
  }

  async canAddMembers(userId: string): Promise<boolean> {
    return (await this.interconnect?.canAddMembers(userId)) ?? false;
  }

  async ensureMember(...args: Parameters<InterconnectApi['ensureMember']>): Promise<void> {
    await this.getInterconnect().ensureMember(...args);
  }

  /** Largest packet that fits between any two servers of the network. */
  async getMtu(networkId: string): Promise<number> {
    return await this.getInterconnect().effectiveMtu(networkId);
  }

  /** Ranges that the swarm must not use for its own networks. */
  async listReservedCidrs(networkId: string): Promise<string[]> {
    return (await this.interconnect?.reservedCidrs(networkId)) ?? [];
  }

  /**
   * Records what the swarm needs and opens its ports. The servers take it over in the background: ask
   * `listAppliedMemberIds` before relying on it.
   */
  async saveUse(use: Omit<InterconnectNetworkUse, 'module'>): Promise<void> {
    await this.interconnect?.setUse({ ...use, module: CONTAINER_MANAGER_MODULE_KEY });
  }

  /** Ids of those members whose servers have taken over the last change of ports. */
  async listAppliedMemberIds(members: ReadonlyArray<{ memberId: string; itemId: string }>): Promise<Set<string>> {
    return (await this.interconnect?.membersWithPolicy(members)) ?? new Set();
  }

  async removeUse(ref: string): Promise<void> {
    await this.interconnect?.removeUse(CONTAINER_MANAGER_MODULE_KEY, ref);
  }

  private getInterconnect(): InterconnectApi {
    if (!this.interconnect) throw new Error('No add-on offers private networks for swarms');

    return this.interconnect;
  }
}
