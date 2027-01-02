import type {
  BindableAddress,
  NetworkHostState,
  NetworkManagerApi,
  NetworkManagerTarget,
  NetworkOwnedChangePlan,
  NetworkOwnedChangeResult,
  NetworkOwnedRemovalPlan,
  NetworkOwnedRows,
  NetworkOwner,
  NetworkReadiness,
} from '@decabill/network-manager-api';
import { Injectable } from '@nestjs/common';

import { bindableAddresses } from '../utils/detect/private-networks.utils';

import { NetworkManagerOwnedChangesService } from './network-manager-owned-changes.service';
import { NetworkManagerSetupService } from './network-manager-setup.service';

/** What other add-ons can ask of Network, see {@link NetworkManagerApi}. */
@Injectable()
export class NetworkManagerApiService implements NetworkManagerApi {
  constructor(
    private readonly setup: NetworkManagerSetupService,
    private readonly ownedChanges: NetworkManagerOwnedChangesService,
  ) {}

  async getReadiness({ subscriptionId, itemId }: NetworkManagerTarget): Promise<NetworkReadiness> {
    return await this.setup.getReadiness(subscriptionId, itemId);
  }

  async peekReadiness({ itemId }: NetworkManagerTarget): Promise<NetworkReadiness> {
    return await this.setup.peekReadiness(itemId);
  }

  async ensureTooling({
    subscriptionId,
    itemId,
  }: NetworkManagerTarget): Promise<{ started: boolean; installed: boolean }> {
    return await this.setup.ensureTooling(subscriptionId, itemId);
  }

  async applyOwnedChange(
    target: NetworkManagerTarget,
    owner: NetworkOwner,
    plan: NetworkOwnedChangePlan,
  ): Promise<NetworkOwnedChangeResult> {
    return await this.ownedChanges.applyOwnedChange(target.subscriptionId, target.itemId, owner, plan);
  }

  async removeOwned(
    target: NetworkManagerTarget,
    ownerModule: string,
    ownerRef?: string,
    plan: NetworkOwnedRemovalPlan = { kind: `${ownerModule}.remove` },
  ): Promise<NetworkOwnedChangeResult> {
    if (ownerRef !== undefined) {
      return await this.ownedChanges.applyOwnedChange(
        target.subscriptionId,
        target.itemId,
        { module: ownerModule, ref: ownerRef },
        { ...plan, removeRuleRefs: [ownerRef], removeEntryRefs: [ownerRef] },
      );
    }

    return await this.ownedChanges.applyOwnedChange(
      target.subscriptionId,
      target.itemId,
      { module: ownerModule, ref: 'all' },
      plan,
      true,
    );
  }

  async deleteOwnedRows({ subscriptionId, itemId }: NetworkManagerTarget, ownerModule: string): Promise<void> {
    await this.ownedChanges.deleteOwnedRows(subscriptionId, itemId, ownerModule);
  }

  async listOwned({ subscriptionId, itemId }: NetworkManagerTarget, ownerModule: string): Promise<NetworkOwnedRows> {
    return await this.ownedChanges.listOwnedRows(subscriptionId, itemId, ownerModule);
  }

  async detect({ subscriptionId, itemId }: NetworkManagerTarget): Promise<NetworkHostState> {
    return await this.ownedChanges.detectForModule(subscriptionId, itemId);
  }

  async listBindableAddresses(target: NetworkManagerTarget): Promise<BindableAddress[]> {
    const state = await this.detect(target);

    return bindableAddresses(state.interfaces, state.primaryInterface);
  }
}
