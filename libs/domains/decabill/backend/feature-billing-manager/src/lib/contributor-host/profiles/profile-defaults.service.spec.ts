import { ProfileDefaultsService } from './profile-defaults.service';

describe('ProfileDefaultsService', () => {
  const environment = { ...process.env };
  const service = new ProfileDefaultsService();

  afterEach(() => {
    process.env = { ...environment };
  });

  it('gives the settings of the tenant', () => {
    process.env['BILLING_DEFAULT_CURRENCY'] = 'CHF';
    process.env['BILLING_DEFAULT_LANGUAGE'] = 'de';
    expect([service.findCurrency(), service.findLanguage()]).toEqual(['CHF', 'de']);

    delete process.env['BILLING_DEFAULT_CURRENCY'];
    expect(service.findCurrency()).toBeUndefined();
  });
});
