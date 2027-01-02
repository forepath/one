import { GERMAN_REGISTRATIONS, GERMAN_TEMPLATE } from '../testing/germany.testing';

import { AccountingCountriesService } from './accounting-countries.service';
import { EINVOICE_MANDATE_COUNTRIES } from './constants/einvoice-mandates.constants';
import { GENERIC_COUNTRY } from './countries/generic.profile';

describe('AccountingCountriesService', () => {
  const countries = new AccountingCountriesService(GERMAN_REGISTRATIONS);

  it('finds countries in any case and uses the generic rules for all others', () => {
    expect(countries.getProfile(' de ').country).toBe('DE');

    for (const other of ['PL', '', null, undefined]) {
      expect(countries.getProfile(other)).toBe(GENERIC_COUNTRY.profile);
    }
  });

  it('offers the charts of all countries, the generic one last', () => {
    expect(countries.listTemplates()).toEqual([GERMAN_TEMPLATE, ...GENERIC_COUNTRY.templates]);
    expect(countries.findTemplate('DE-SKR03')).toBe(GERMAN_TEMPLATE);
    expect(countries.findTemplate('FR-PCG')).toBeNull();
    expect(countries.findTemplate(null)).toBeNull();
  });

  it('works without contributors', () => {
    expect(new AccountingCountriesService().getProfile('DE')).toBe(GENERIC_COUNTRY.profile);
  });

  it('lists e-invoicing mandate notices', () => {
    for (const country of ['IT', 'PL', 'HU', 'RO', 'GR', 'PT', 'HR', 'FR', 'BE', 'ES', 'SK']) {
      expect(EINVOICE_MANDATE_COUNTRIES[country]).toEqual(expect.any(String));
    }
  });
});
