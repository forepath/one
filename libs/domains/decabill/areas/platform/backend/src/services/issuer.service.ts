import type { IssuerProfile, IssuerProfilesApi } from '@decabill/platform-api';
import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import { BadRequestException, Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';

import { PLATFORM_SETTINGS } from '../constants/platform.settings';

/** The company of the current tenant. Reads the settings on every call, so that changes count at once. */
@Injectable()
export class IssuerService implements IssuerProfilesApi, OnModuleInit {
  private readonly logger = new Logger(IssuerService.name);

  constructor(@Inject(PLATFORM_SETTINGS.token) private readonly settings: SettingsOf<typeof PLATFORM_SETTINGS>) {}

  onModuleInit(): void {
    if (!this.isComplete()) {
      this.logger.warn(
        'The issuer is incomplete. Invoices cannot be created until the settings BILLING_ISSUER_* are set.',
      );
    }
  }

  getConfig(): IssuerProfile {
    const { settings } = this;

    return {
      name: settings.issuerName ?? '',
      vatId: settings.issuerVatId ?? '',
      addressLine1: settings.issuerAddressLine1 ?? '',
      postalCode: settings.issuerPostalCode ?? '',
      city: settings.issuerCity ?? '',
      country: settings.issuerCountry,
      email: settings.issuerEmail,
      contactName: settings.issuerContactName,
      contactPhone: settings.issuerContactPhone,
      bank: settings.issuerBank,
      iban: settings.issuerIban,
      bic: settings.issuerBic,
    };
  }

  assertConfigured(): void {
    if (!this.isComplete()) throw new BadRequestException('Billing issuer is not configured');
  }

  findIssuerName(): string | null {
    return this.settings.issuerName ?? null;
  }

  getCountry(): string {
    return this.settings.issuerCountry.toUpperCase();
  }

  private isComplete(): boolean {
    const { name, vatId, addressLine1, postalCode, city } = this.getConfig();

    return [name, vatId, addressLine1, postalCode, city].every(Boolean);
  }
}
