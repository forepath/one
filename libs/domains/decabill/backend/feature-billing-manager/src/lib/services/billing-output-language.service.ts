import {
  FALLBACK_OUTPUT_LANGUAGE,
  normalizeOutputLanguage,
  resolveOutputLanguage,
  type OutputLanguage,
} from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { localizedSettingKey } from '../constants/billing-settings.catalog';
import { CustomerProfilesRepository } from '../repositories/customer-profiles.repository';
import { EmployeeProfilesRepository } from '../repositories/employee-profiles.repository';

/** Setting holding the tenant's default output language. */
export const BILLING_DEFAULT_LANGUAGE_KEY = 'BILLING_DEFAULT_LANGUAGE';

/** Anything that carries a frozen output language (issued invoices, offers, notices, ...). */
export interface LanguageCarrier {
  language?: string | null;
}

/**
 * Resolves output languages of documents and emails:
 * - recipient profile language (customer or employee) → tenant default (`BILLING_DEFAULT_LANGUAGE`, settings
 *   resolution: tenant override → override for all tenants → environment) → `en`;
 * - issued records reuse their frozen language (`language` column; legacy rows without one are English);
 * - tenant texts printed on documents use their `<KEY>_<LANG>` variant, else the plain key.
 *
 * Call inside the tenant context (settings are tenant scoped).
 */
@Injectable()
export class BillingOutputLanguageService {
  constructor(
    private readonly customerProfiles: CustomerProfilesRepository,
    private readonly employeeProfiles: EmployeeProfilesRepository,
  ) {}

  /** Tenant default output language. */
  defaultLanguage(): OutputLanguage {
    return resolveOutputLanguage(process.env[BILLING_DEFAULT_LANGUAGE_KEY]);
  }

  /** Language of a profile-like record (customer or employee profile), else the default. */
  forProfile(profile: LanguageCarrier | null | undefined): OutputLanguage {
    return resolveOutputLanguage(profile?.language, this.defaultLanguage());
  }

  /** Language of outputs addressed to a customer account. */
  async forCustomer(userId: string | null | undefined): Promise<OutputLanguage> {
    if (!userId) {
      return this.defaultLanguage();
    }

    return this.forProfile(await this.customerProfiles.findByUserId(userId));
  }

  /** Language of outputs addressed to an employee (admin / manager account). */
  async forEmployee(userId: string | null | undefined): Promise<OutputLanguage> {
    if (!userId) {
      return this.defaultLanguage();
    }

    return this.forProfile(await this.employeeProfiles.findByUserId(userId));
  }

  /** Frozen language of an issued record; rows issued before multi-language outputs are English. */
  ofRecord(record: LanguageCarrier | null | undefined): OutputLanguage {
    return normalizeOutputLanguage(record?.language) ?? FALLBACK_OUTPUT_LANGUAGE;
  }

  /** Tenant text in a language: the `<KEY>_<LANG>` variant when set, else the plain setting (trimmed, '' when unset). */
  localizedSetting(key: string, language: OutputLanguage): string {
    const localized = process.env[localizedSettingKey(key, language)]?.trim();

    if (localized) {
      return localized;
    }

    return process.env[key]?.trim() ?? '';
  }
}
