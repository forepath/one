import { Logger } from '@nestjs/common';

import { PLATFORM_SETTINGS } from '../constants/platform.settings';

import { IssuerService } from './issuer.service';

const COMPLETE = {
  BILLING_ISSUER_NAME: 'Acme GmbH',
  BILLING_ISSUER_VAT_ID: 'DE123',
  BILLING_ISSUER_ADDRESS_LINE1: 'Street 1',
  BILLING_ISSUER_POSTAL_CODE: '10115',
  BILLING_ISSUER_CITY: 'Berlin',
};

describe('IssuerService', () => {
  const env = { ...process.env };
  const service = new IssuerService(PLATFORM_SETTINGS.values);

  beforeEach(() => {
    for (const name of Object.keys(process.env)) {
      if (name.startsWith('BILLING_ISSUER_')) delete process.env[name];
    }
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(() => {
    process.env = env;
  });

  it('reads the company from the settings', () => {
    Object.assign(process.env, COMPLETE, {
      BILLING_ISSUER_COUNTRY: 'AT',
      BILLING_ISSUER_BANK: 'Example Bank',
      BILLING_ISSUER_IBAN: 'DE89370400440532013000',
      BILLING_ISSUER_BIC: 'COBADEFFXXX',
      BILLING_ISSUER_CONTACT_NAME: ' Accounting ',
      BILLING_ISSUER_CONTACT_PHONE: ' ',
    });

    expect(service.getConfig()).toEqual({
      name: 'Acme GmbH',
      vatId: 'DE123',
      addressLine1: 'Street 1',
      postalCode: '10115',
      city: 'Berlin',
      country: 'AT',
      email: undefined,
      contactName: 'Accounting',
      contactPhone: undefined,
      bank: 'Example Bank',
      iban: 'DE89370400440532013000',
      bic: 'COBADEFFXXX',
    });
  });

  it('is complete with name, VAT id and address', () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

    expect(() => service.assertConfigured()).toThrow('Billing issuer is not configured');
    service.onModuleInit();
    expect(warn).toHaveBeenCalledTimes(1);

    Object.assign(process.env, COMPLETE);

    expect(() => service.assertConfigured()).not.toThrow();
    service.onModuleInit();
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it.each([
    [' Acme GmbH ', 'Acme GmbH'],
    ['  ', null],
    [undefined, null],
  ])('reads the company name "%s"', (value, expected) => {
    if (value !== undefined) process.env['BILLING_ISSUER_NAME'] = value;

    expect(service.findIssuerName()).toBe(expected);
  });

  it.each([
    ['fr', 'FR'],
    ['', 'DE'],
    [undefined, 'DE'],
  ])('reads the country "%s"', (value, expected) => {
    if (value !== undefined) process.env['BILLING_ISSUER_COUNTRY'] = value;

    expect(service.getCountry()).toBe(expected);
  });
});
