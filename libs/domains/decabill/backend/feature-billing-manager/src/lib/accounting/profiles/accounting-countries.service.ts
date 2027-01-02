import {
  type AccountingCountry,
  accountingCountry,
  type AccountingCountryProfile,
  type ChartTemplate,
} from '@forepath/decabill/backend/util-contributor-host';
import { RegistrationSet } from '@forepath/shared/backend/util-contributors';
import { Injectable, Optional } from '@nestjs/common';

import { GENERIC_COUNTRY } from './countries/generic.profile';

/** Common names that are not the ISO code of the country. */
const ALIASES: Readonly<Record<string, string>> = { UK: 'GB' };

/** The countries that contributors bring, and the generic one for all others. */
@Injectable()
export class AccountingCountriesService {
  private readonly countries: readonly AccountingCountry[];

  constructor(@Optional() registrations?: RegistrationSet) {
    const contributed = registrations?.contributions(accountingCountry) ?? [];

    this.countries = [...contributed.map(({ value }) => value), GENERIC_COUNTRY];
  }

  /** The rules for the country of the issuer. */
  getProfile(country: string | null | undefined): AccountingCountryProfile {
    const normalized = (country ?? '').trim().toUpperCase();
    const code = ALIASES[normalized] ?? normalized;

    return (this.countries.find(({ profile }) => profile.country === code) ?? GENERIC_COUNTRY).profile;
  }

  listTemplates(): ChartTemplate[] {
    return this.countries.flatMap(({ templates }) => templates);
  }

  findTemplate(key: string | null | undefined): ChartTemplate | null {
    return this.listTemplates().find((template) => template.key === key) ?? null;
  }
}
