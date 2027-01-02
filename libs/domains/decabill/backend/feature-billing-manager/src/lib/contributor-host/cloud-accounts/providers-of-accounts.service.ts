import type {
  BillingProviderModule,
  ProviderDetailDto,
  ProvisioningCredentials,
} from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import type { AccountProvidersApi } from '../../cloud-accounts/types/account-providers.types';
import { ProviderModuleRegistryService } from '../../services/provider-module-registry.service';
import { ProviderRegistryService } from '../../services/provider-registry.service';
import { ProvisioningDispatchService } from '../../services/provisioning-dispatch.service';

/** Tells the area cloud-accounts what the providers can do. Goes with the area servers. */
@Injectable()
export class ProvidersOfAccountsService implements AccountProvidersApi {
  constructor(
    private readonly details: ProviderRegistryService,
    private readonly modules: ProviderModuleRegistryService,
    private readonly provisioning: ProvisioningDispatchService,
  ) {}

  list(): ProviderDetailDto[] {
    return this.details.getProviders();
  }

  find(providerId: string): ProviderDetailDto | null {
    return this.details.getProvider(providerId) ?? null;
  }

  findModule(providerId: string): BillingProviderModule | null {
    return this.modules.get(providerId) ?? null;
  }

  async hasServer(providerId: string, reference: string, credentials: ProvisioningCredentials): Promise<boolean> {
    return Boolean(await this.provisioning.getServerInfo(providerId, reference, credentials));
  }
}
