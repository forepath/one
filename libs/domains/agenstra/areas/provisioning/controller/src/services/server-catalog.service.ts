import type { ProviderLocation, ServerProviderInfo, ServerType } from '@agenstra/provisioning-api';
import { Injectable } from '@nestjs/common';

import { ServerProvidersService } from './server-providers.service';

/** What can be chosen for a new server. */
@Injectable()
export class ServerCatalogService {
  constructor(private readonly providers: ServerProvidersService) {}

  listProviders(): ServerProviderInfo[] {
    return this.providers
      .listOffered()
      .map((provider) => ({ type: provider.getType(), displayName: provider.getDisplayName() }));
  }

  /** With a location only what is offered there, at its prices. */
  async listServerTypes(providerType: string, location?: string): Promise<ServerType[]> {
    return await this.providers.getOffered(providerType).getServerTypes(location ? { location } : undefined);
  }

  async listLocations(providerType: string): Promise<ProviderLocation[]> {
    return await this.providers.getOffered(providerType).getLocations();
  }
}
