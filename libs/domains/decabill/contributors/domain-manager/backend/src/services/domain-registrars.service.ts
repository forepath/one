import {
  CURRENCY_RATES,
  type CurrencyRatesApi,
  type DomainRegistrarApi,
  PROVIDER_CREDENTIALS,
  type ProviderCredentialsApi,
  REGISTRARS,
  type RegistrarsApi,
  SERVICES,
  type ServicesApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';

import type { DomainEntity } from '../entities/domain.entity';
import type { DomainRegistrarAccess } from '../types/domain-services.types';

/** Registrars and the account a domain is in. */
@Injectable()
export class DomainRegistrarsService {
  constructor(
    @Inject(REGISTRARS) private readonly registrars: RegistrarsApi,
    @Inject(PROVIDER_CREDENTIALS) private readonly credentials: ProviderCredentialsApi,
    @Inject(SERVICES) private readonly items: ServicesApi,
    @Inject(CURRENCY_RATES) private readonly rates: CurrencyRatesApi,
  ) {}

  api(providerId: string): DomainRegistrarApi {
    const api = this.registrars.find(providerId);

    if (!api) throw new Error(`The registrar ${providerId} is not available`);

    return api;
  }

  /** Every registered registrar. */
  ids(): string[] {
    return this.registrars.listIds();
  }

  displayName(providerId: string): string {
    return this.registrars.getDisplayName(providerId);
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
    return currency === 'EUR' ? 1 : await this.rates.findRatePerEuro(currency);
  }
}
