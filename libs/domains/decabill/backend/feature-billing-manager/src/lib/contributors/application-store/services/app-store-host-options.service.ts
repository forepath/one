import { Injectable, Logger, Optional } from '@nestjs/common';

import { ContainerManagerModuleApi } from '../../container-manager/services/container-manager-module-api.service';
import { NetworkManagerModuleApi } from '../../network-manager/services/network-manager-module-api.service';
import {
  type AppStoreAddressOption,
  type AppStoreNetworkOption,
  toAddressOptions,
  toNetworkOptions,
} from '../utils/app-store-host-options.utils';

import type { AppStoreServiceContext } from './app-store-access.service';

export interface AppStoreHostOptions {
  /** Addresses of the server (Network Manager); null when they could not be read. */
  addresses: AppStoreAddressOption[] | null;
  /** Joinable Docker networks (Container Manager); null when they could not be read. */
  networks: AppStoreNetworkOption[] | null;
}

/**
 * What an installation can bind to on its server: the addresses the Network Manager detects and the Docker networks
 * the Container Manager lists. The install form offers only these, and the planner accepts only these (values that do
 * not exist on the server fail at deployment anyway).
 */
@Injectable()
export class AppStoreHostOptionsService {
  private readonly logger = new Logger(AppStoreHostOptionsService.name);

  constructor(
    private readonly containerManager: ContainerManagerModuleApi,
    @Optional() private readonly networkApi?: NetworkManagerModuleApi,
  ) {}

  async load(
    service: AppStoreServiceContext,
    parts: { addresses?: boolean; networks?: boolean } = {},
  ): Promise<AppStoreHostOptions> {
    const wantAddresses = parts.addresses ?? true;
    const wantNetworks = parts.networks ?? true;
    const [addresses, networks] = await Promise.all([
      wantAddresses ? this.addresses(service) : Promise.resolve(null),
      wantNetworks ? this.networks(service) : Promise.resolve(null),
    ]);

    return { addresses, networks };
  }

  private async addresses(service: AppStoreServiceContext): Promise<AppStoreAddressOption[] | null> {
    if (!this.networkApi || !service.modules.networkManager) return null;

    try {
      return toAddressOptions(
        await this.networkApi.bindableAddresses({ subscriptionId: service.subscription.id, itemId: service.item.id }),
      );
    } catch (error) {
      this.logger.debug(`Addresses of ${service.item.id} not read: ${(error as Error).message}`);

      return null;
    }
  }

  private async networks(service: AppStoreServiceContext): Promise<AppStoreNetworkOption[] | null> {
    try {
      const target = await this.containerManager.target(service.subscription.id, service.item.id);

      return toNetworkOptions(await this.containerManager.listNetworks(target));
    } catch (error) {
      this.logger.debug(`Networks of ${service.item.id} not read: ${(error as Error).message}`);

      return null;
    }
  }
}
