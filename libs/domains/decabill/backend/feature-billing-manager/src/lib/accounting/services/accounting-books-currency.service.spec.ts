import { getTenantId } from '@forepath/shared/backend';
import {
  GLOBAL_SETTINGS_SCOPE,
  registerSettingDefinitions,
  replaceSettingsOverrides,
  resetSettingsOverridesRegistryForTests,
  resolveSettingValue,
  type SettingDefinition,
  type SettingsOverrideRecord,
} from '@forepath/shared/backend/util-settings-overrides';
import { BadRequestException, ConflictException } from '@nestjs/common';

import { BILLING_SETTINGS } from '../../constants/billing-settings.catalog';

import {
  ACCOUNTING_ENABLED_SETTING,
  ACCOUNTING_ISSUER_PREREQUISITE_SETTINGS,
  AccountingBooksCurrencyService,
  FUNCTIONAL_CURRENCY_SETTING,
} from './accounting-books-currency.service';

/** Issuer prerequisites shared by every tenant (environment); the issuer name is set per tenant. */
const ISSUER_ENV = {
  BILLING_ISSUER_ADDRESS_LINE1: 'Main St 1',
  BILLING_ISSUER_POSTAL_CODE: '10115',
  BILLING_ISSUER_CITY: 'Berlin',
  BILLING_ISSUER_COUNTRY: 'DE',
};

describe('AccountingBooksCurrencyService', () => {
  let configured: string[];
  let enabled: Set<string>;
  const config = {
    isEnabled: jest.fn(() => enabled.has(getTenantId() ?? '')),
    getConfig: jest.fn(() => ({
      functionalCurrency: (resolveSettingValue(FUNCTIONAL_CURRENCY_SETTING) ?? 'EUR').toUpperCase(),
    })),
  };
  const tenants = { getConfiguredTenants: jest.fn(() => configured) };
  const service = new AccountingBooksCurrencyService(config as never, tenants as never);
  /** Tenants whose issuer name is set (complete prerequisites); `[scope, value, key = functional currency]`. */
  let named: string[];
  const overrides = (records: Array<[string, string] | [string, string, string]>) =>
    replaceSettingsOverrides([
      ...named.map(
        (tenantId): SettingsOverrideRecord => ({
          scopeKey: tenantId,
          settingKey: 'BILLING_ISSUER_NAME',
          value: `Issuer ${tenantId}`,
        }),
      ),
      ...records.map(
        ([scopeKey, value, settingKey]): SettingsOverrideRecord => ({
          scopeKey,
          settingKey: settingKey ?? FUNCTIONAL_CURRENCY_SETTING,
          value,
        }),
      ),
    ]);

  beforeEach(() => {
    resetSettingsOverridesRegistryForTests();
    registerSettingDefinitions([
      ...BILLING_SETTINGS,
      // The area platform brings them along.
      ...ACCOUNTING_ISSUER_PREREQUISITE_SETTINGS.map(
        (key): SettingDefinition => ({ key, category: 'issuer', type: 'string', scope: 'tenant' }),
      ),
    ]);
    configured = ['default', 'acme', 'beta'];
    enabled = new Set(['default', 'acme', 'beta']);
    named = ['default', 'acme', 'beta'];
    delete process.env[FUNCTIONAL_CURRENCY_SETTING];
    delete process.env['BILLING_ISSUER_NAME'];
    process.env[ACCOUNTING_ENABLED_SETTING] = 'true';
    Object.assign(process.env, ISSUER_ENV);
    overrides([]);
    jest.clearAllMocks();
  });

  afterAll(() => {
    resetSettingsOverridesRegistryForTests();
    delete process.env[ACCOUNTING_ENABLED_SETTING];

    for (const key of Object.keys(ISSUER_ENV)) delete process.env[key];
  });

  it('is consistent when every tenant of the books uses the default EUR', () => {
    expect(service.state()).toEqual({
      consistent: true,
      groups: [{ currency: 'EUR', tenantIds: ['acme', 'beta', 'default'] }],
    });
    expect(() => service.assertConsistent()).not.toThrow();
  });

  it('groups tenants by currency and blocks postings on a split', () => {
    overrides([['beta', 'USD']]);

    expect(service.state()).toEqual({
      consistent: false,
      groups: [
        { currency: 'EUR', tenantIds: ['acme', 'default'] },
        { currency: 'USD', tenantIds: ['beta'] },
      ],
    });
    expect(() => service.assertConsistent()).toThrow(ConflictException);
    expect(() => service.assertConsistent()).toThrow(/EUR: acme, default; USD: beta/);
  });

  it('ignores tenants without accounting (they do not share the books)', () => {
    named = ['default', 'acme'];
    overrides([['beta', 'USD']]);
    enabled.delete('beta');

    expect(service.state().consistent).toBe(true);
    expect(() => service.assertSettingChange({ level: 'tenant', tenantId: 'beta', value: 'CHF' })).not.toThrow();
  });

  it('never checks single-tenant installations', () => {
    configured = ['default'];
    enabled = new Set(['default']);

    expect(() => service.assertSettingChange({ level: 'tenant', tenantId: 'default', value: 'USD' })).not.toThrow();
    expect(() => service.assertConsistent()).not.toThrow();
    expect(config.isEnabled).not.toHaveBeenCalled();
  });

  it('rejects a tenant override that differs from the other tenants of the books', () => {
    expect(() => service.assertSettingChange({ level: 'tenant', tenantId: 'acme', value: 'usd' })).toThrow(
      BadRequestException,
    );
    expect(() => service.assertSettingChange({ level: 'tenant', tenantId: 'acme', value: 'USD' })).toThrow(
      /acme; EUR: beta, default|EUR: beta, default; USD: acme/,
    );
    expect(() => service.assertSettingChange({ level: 'tenant', tenantId: 'acme', value: 'EUR' })).not.toThrow();
  });

  it('allows a change for all tenants unless a tenant override keeps another currency', () => {
    expect(() => service.assertSettingChange({ level: 'global', value: 'CHF' })).not.toThrow();

    overrides([['acme', 'EUR']]);

    expect(() => service.assertSettingChange({ level: 'global', value: 'CHF' })).toThrow(
      /CHF: beta, default; EUR: acme/,
    );
  });

  it('checks resets: a tenant override reset falls back to the value for all tenants, a global reset to the environment', () => {
    overrides([
      [GLOBAL_SETTINGS_SCOPE, 'CHF'],
      ['acme', 'CHF'],
      ['beta', 'CHF'],
      ['default', 'CHF'],
    ]);

    expect(() => service.assertSettingChange({ level: 'tenant', tenantId: 'acme', value: null })).not.toThrow();
    // Tenant overrides keep CHF everywhere: resetting the value for all tenants changes nothing.
    expect(() => service.assertSettingChange({ level: 'global', value: null })).not.toThrow();

    overrides([[GLOBAL_SETTINGS_SCOPE, 'CHF']]);
    process.env[FUNCTIONAL_CURRENCY_SETTING] = 'EUR';

    try {
      expect(() => service.assertSettingChange({ level: 'global', value: null })).not.toThrow();

      overrides([
        [GLOBAL_SETTINGS_SCOPE, 'CHF'],
        ['acme', 'CHF'],
      ]);

      expect(() => service.assertSettingChange({ level: 'global', value: null })).toThrow(/CHF: acme; EUR/);
    } finally {
      delete process.env[FUNCTIONAL_CURRENCY_SETTING];
    }
  });

  it('allows step-by-step repair of an existing split, but not a new currency', () => {
    overrides([
      ['acme', 'USD'],
      ['beta', 'CHF'],
    ]);

    // 3 currencies → 2: allowed.
    expect(() => service.assertSettingChange({ level: 'tenant', tenantId: 'beta', value: 'EUR' })).not.toThrow();
    // Still 3: rejected.
    expect(() => service.assertSettingChange({ level: 'tenant', tenantId: 'beta', value: 'GBP' })).toThrow(
      BadRequestException,
    );
  });

  describe('other paths into the books (unanimous rule)', () => {
    it('rejects completing the issuer details of a tenant with another functional currency', () => {
      named = ['default', 'acme'];
      overrides([['beta', 'USD']]);

      expect(() =>
        service.assertSettingChange({
          key: 'BILLING_ISSUER_NAME',
          level: 'tenant',
          tenantId: 'beta',
          value: 'Beta Ltd',
        }),
      ).toThrow(/this change to BILLING_ISSUER_NAME would leave EUR: acme, default; USD: beta/);
    });

    it('allows completing the issuer details of a tenant with the same currency', () => {
      named = ['default', 'acme'];
      overrides([]);

      expect(() =>
        service.assertSettingChange({
          key: 'BILLING_ISSUER_NAME',
          level: 'tenant',
          tenantId: 'beta',
          value: 'Beta Ltd',
        }),
      ).not.toThrow();
    });

    it('rejects enabling accounting while the tenants would disagree on the currency', () => {
      process.env[ACCOUNTING_ENABLED_SETTING] = 'false';
      overrides([['beta', 'USD']]);

      expect(() =>
        service.assertSettingChange({ key: ACCOUNTING_ENABLED_SETTING, level: 'global', value: 'true' }),
      ).toThrow(/this change to BILLING_ACCOUNTING_ENABLED would leave EUR: acme, default; USD: beta/);
      expect(() =>
        service.assertSettingChange({ key: ACCOUNTING_ENABLED_SETTING, level: 'global', value: 'false' }),
      ).not.toThrow();
    });

    it('allows enabling accounting when all tenants use one currency', () => {
      process.env[ACCOUNTING_ENABLED_SETTING] = 'false';

      expect(() =>
        service.assertSettingChange({ key: ACCOUNTING_ENABLED_SETTING, level: 'global', value: 'true' }),
      ).not.toThrow();
    });

    it('rejects resetting an issuer override that brings in a tenant with another currency (environment fills it)', () => {
      named = ['default', 'acme'];
      overrides([
        ['beta', 'USD'],
        ['beta', '', 'BILLING_ISSUER_CITY'],
      ]);
      process.env['BILLING_ISSUER_NAME'] = 'Env issuer';

      try {
        // beta has the env name but its empty city override keeps it out; resetting the override brings it in.
        expect(() =>
          service.assertSettingChange({ key: 'BILLING_ISSUER_CITY', level: 'tenant', tenantId: 'beta', value: null }),
        ).toThrow(BadRequestException);
      } finally {
        delete process.env['BILLING_ISSUER_NAME'];
      }
    });

    it('does not block unrelated edits while a split already exists', () => {
      overrides([['beta', 'USD']]);

      // Renaming an issuer already in the books changes no membership or currency.
      expect(() =>
        service.assertSettingChange({
          key: 'BILLING_ISSUER_NAME',
          level: 'tenant',
          tenantId: 'acme',
          value: 'Acme AG',
        }),
      ).not.toThrow();
    });

    it('ignores settings that cannot change the books', () => {
      overrides([['beta', 'USD']]);

      expect(() =>
        service.assertSettingChange({ key: 'BILLING_ISSUER_EMAIL', level: 'tenant', tenantId: 'beta', value: 'x@y.z' }),
      ).not.toThrow();
    });
  });

  it('leaves malformed values to the setting validation', () => {
    expect(() => service.assertSettingChange({ level: 'tenant', tenantId: 'acme', value: 'not a code' })).not.toThrow();
  });
});
