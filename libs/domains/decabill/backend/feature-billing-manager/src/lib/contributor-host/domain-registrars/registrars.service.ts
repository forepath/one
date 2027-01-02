import {
  type DomainRegistrarApi,
  isDomainProvider,
  type RegistrarsApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { ProviderModuleRegistryService } from '../../services/provider-module-registry.service';
import { ProviderRegistryService } from '../../services/provider-registry.service';

/** Gives contributors the registrars, also those of packages in the older format. */
@Injectable()
export class RegistrarsService implements RegistrarsApi {
  constructor(
    private readonly modules: ProviderModuleRegistryService,
    private readonly providers: ProviderRegistryService,
  ) {}

  find(providerId: string): DomainRegistrarApi | null {
    return this.modules.get(providerId)?.domains ?? null;
  }

  listIds(): string[] {
    return this.modules
      .list()
      .filter(({ id, domains }) => domains && isDomainProvider(id))
      .map(({ id }) => id);
  }

  getDisplayName(providerId: string): string {
    return this.providers.getProvider(providerId)?.displayName ?? providerId;
  }
}
