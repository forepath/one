import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';

import { AccountingFxService } from '../../../accounting/services/accounting-fx.service';
import { isoToday } from '../../../accounting/utils/accounting-date.util';
import { CustomerCloudCredentialsService } from '../../../cloud-accounts/services/customer-cloud-credentials.service';
import { SubscriptionItemsRepository } from '../../../repositories/subscription-items.repository';
import { ProviderModuleRegistryService } from '../../../services/provider-module-registry.service';
import { ProviderRegistryService } from '../../../services/provider-registry.service';
import type { ProvisioningCredentials } from '../../../utils/provider-env-defaults.utils';
import { isDomainProvider } from '../../../utils/service-kind.utils';
import type { DomainRegistrarApi } from '../../shared/domain-registrar.types';
import type { DomainEntity } from '../entities/domain.entity';

export interface DomainRegistrarAccess {
  api: DomainRegistrarApi;
  credentials: ProvisioningCredentials;
}

/** Registrars and the account a domain is in. */
@Injectable()
export class DomainRegistrarsService {
  constructor(
    private readonly modules: ProviderModuleRegistryService,
    private readonly providers: ProviderRegistryService,
    private readonly credentials: CustomerCloudCredentialsService,
    private readonly items: SubscriptionItemsRepository,
    private readonly moduleRef: ModuleRef,
  ) {}

  api(providerId: string): DomainRegistrarApi {
    const api = this.modules.get(providerId)?.domains;

    if (!api) throw new Error(`The registrar ${providerId} is not available`);

    return api;
  }

  /** Every registered registrar. */
  ids(): string[] {
    return this.modules
      .list()
      .filter((module) => module.domains && isDomainProvider(module.id))
      .map((module) => module.id);
  }

  displayName(providerId: string): string {
    return this.providers.getProvider(providerId)?.displayName ?? providerId;
  }

  /** The API with the credentials of the account the domain is in: the customer's (strict) or the service type's. */
  async access(domain: DomainEntity): Promise<DomainRegistrarAccess> {
    const item = await this.items.findByIdWithRelations(domain.subscriptionItemId);

    return {
      api: this.api(domain.providerId),
      credentials: await this.credentials.credentialsFor(
        { customerCloudAccountId: domain.customerCloudAccountId, serviceType: item?.serviceType ?? null },
        domain.providerId,
      ),
    };
  }

  /** Units of a currency per 1 EUR today; null without a rate. */
  async ratePerEur(currency: string): Promise<number | null> {
    if (currency === 'EUR') return 1;

    // The accounting module imports this one's host: resolved when it is needed.
    const found = await this.moduleRef
      .get(AccountingFxService, { strict: false })
      .findRate(currency, isoToday(), 'EUR');

    return found && found.rate > 0 ? found.rate : null;
  }
}
