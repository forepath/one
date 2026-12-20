import { BillingOutputLanguageService } from './billing-output-language.service';

describe('BillingOutputLanguageService', () => {
  const customerProfiles = { findByUserId: jest.fn() };
  const employeeProfiles = { findByUserId: jest.fn() };
  const service = new BillingOutputLanguageService(customerProfiles as never, employeeProfiles as never);
  const env = { ...process.env };

  afterEach(() => {
    process.env = { ...env };
    jest.resetAllMocks();
  });

  it('defaults to English and follows the tenant default', () => {
    delete process.env['BILLING_DEFAULT_LANGUAGE'];
    expect(service.defaultLanguage()).toBe('en');

    process.env['BILLING_DEFAULT_LANGUAGE'] = 'de';
    expect(service.defaultLanguage()).toBe('de');

    process.env['BILLING_DEFAULT_LANGUAGE'] = 'xx';
    expect(service.defaultLanguage()).toBe('en');
  });

  it('prefers the profile language over the default', async () => {
    process.env['BILLING_DEFAULT_LANGUAGE'] = 'de';
    customerProfiles.findByUserId.mockResolvedValueOnce({ language: 'en' }).mockResolvedValueOnce({ language: null });
    employeeProfiles.findByUserId.mockResolvedValueOnce(null);

    await expect(service.forCustomer('u1')).resolves.toBe('en');
    await expect(service.forCustomer('u2')).resolves.toBe('de');
    await expect(service.forEmployee('u3')).resolves.toBe('de');
    await expect(service.forCustomer(null)).resolves.toBe('de');
  });

  it('reuses frozen record languages; legacy rows are English', () => {
    process.env['BILLING_DEFAULT_LANGUAGE'] = 'de';

    expect(service.ofRecord({ language: 'de' })).toBe('de');
    expect(service.ofRecord({ language: null })).toBe('en');
    expect(service.ofRecord(undefined)).toBe('en');
  });

  it('reads localized tenant texts with fallback to the plain setting', () => {
    process.env['BILLING_DEFAULT_DELIVERY_TERMS_TEXT'] = 'Delivered free';
    process.env['BILLING_DEFAULT_DELIVERY_TERMS_TEXT_DE'] = 'Frei Haus';

    expect(service.localizedSetting('BILLING_DEFAULT_DELIVERY_TERMS_TEXT', 'de')).toBe('Frei Haus');
    expect(service.localizedSetting('BILLING_DEFAULT_DELIVERY_TERMS_TEXT', 'en')).toBe('Delivered free');

    delete process.env['BILLING_DEFAULT_DELIVERY_TERMS_TEXT'];
    expect(service.localizedSetting('BILLING_DEFAULT_DELIVERY_TERMS_TEXT', 'en')).toBe('');
  });
});
