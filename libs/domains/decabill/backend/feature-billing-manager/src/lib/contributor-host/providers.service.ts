import type { ProviderRecord, ProvidersApi } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { ProviderModuleRegistryService } from '../services/provider-module-registry.service';
import { ProviderRegistryService } from '../services/provider-registry.service';

/** Tells contributors what the providers of this installation can do. */
@Injectable()
export class ProvidersService implements ProvidersApi {
  constructor(
    private readonly details: ProviderRegistryService,
    private readonly modules: ProviderModuleRegistryService,
  ) {}

  find(providerId: string): ProviderRecord | null {
    const detail = this.details.getProvider(providerId);
    const module = this.modules.get(providerId);

    return detail || module
      ? {
          displayName: detail?.displayName ?? providerId,
          alertRules: module?.alertRules ?? [],
          hasServerMetrics: module?.getServerMetrics !== undefined,
        }
      : null;
  }
}
