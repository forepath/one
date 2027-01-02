import { CONTAINER_MANAGER_API, type ContainerManagerApi } from '@decabill/container-manager-api';
import { NETWORK_MANAGER_API, type NetworkManagerApi } from '@decabill/network-manager-api';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';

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
  /** What the server has (Container Manager); null when it could not be read. */
  resources: { cpus: number; memoryBytes: number; limitedMemoryBytes: number } | null;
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
    @Inject(CONTAINER_MANAGER_API) private readonly containers: ContainerManagerApi,
    @Optional() @Inject(NETWORK_MANAGER_API) private readonly networkApi?: NetworkManagerApi,
  ) {}

  async load(
    service: AppStoreServiceContext,
    parts: { addresses?: boolean; networks?: boolean } = {},
  ): Promise<AppStoreHostOptions> {
    const wantAddresses = parts.addresses ?? true;
    const wantNetworks = parts.networks ?? true;
    const [addresses, docker] = await Promise.all([
      wantAddresses ? this.addresses(service) : Promise.resolve(null),
      wantNetworks ? this.docker(service) : Promise.resolve(null),
    ]);

    return { addresses, networks: docker?.networks ?? null, resources: docker?.resources ?? null };
  }

  private async addresses(service: AppStoreServiceContext): Promise<AppStoreAddressOption[] | null> {
    if (!this.networkApi || !service.modules.networkManager) return null;

    try {
      return toAddressOptions(
        await this.networkApi.listBindableAddresses({
          subscriptionId: service.subscription.id,
          itemId: service.item.id,
        }),
      );
    } catch (error) {
      this.logger.debug(`Addresses of ${service.item.id} not read: ${(error as Error).message}`);

      return null;
    }
  }

  private async docker(
    service: AppStoreServiceContext,
  ): Promise<{ networks: AppStoreNetworkOption[]; resources: AppStoreHostOptions['resources'] } | null> {
    try {
      const target = await this.containers.hosts.getTarget(service.subscription.id, service.item.id);
      const { networks, host } = await this.containers.hosts.getOverview(target);

      return {
        networks: toNetworkOptions(networks),
        resources: host && {
          cpus: host.cpus,
          memoryBytes: host.memoryBytes,
          limitedMemoryBytes: host.limitedMemoryBytes,
        },
      };
    } catch (error) {
      this.logger.debug(`Docker of ${service.item.id} not read: ${(error as Error).message}`);

      return null;
    }
  }
}
