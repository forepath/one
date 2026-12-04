import { normalizeSettingValue } from '@forepath/shared/backend/util-settings-overrides';

import { BILLING_SETTINGS, BILLING_SETTINGS_CATEGORIES } from './billing-settings.catalog';

describe('BILLING_SETTINGS', () => {
  it('uses unique keys and known categories', () => {
    expect(new Set(BILLING_SETTINGS.map((setting) => setting.key)).size).toBe(BILLING_SETTINGS.length);

    for (const setting of BILLING_SETTINGS) {
      expect(BILLING_SETTINGS_CATEGORIES).toContain(setting.category);
    }
  });

  it('does not expose infrastructure, cryptography, authentication or tenancy settings', () => {
    const keys = BILLING_SETTINGS.map((setting) => setting.key);

    for (const excluded of [
      'ENCRYPTION_KEY',
      'BILLING_FILE_SIGNING_SECRET',
      'JWT_SECRET',
      'STATIC_API_KEY',
      'STATIC_API_KEY_TENANT_ID',
      'DB_PASSWORD',
      'VALKEY_PASSWORD',
      'CORS_ORIGIN',
      'TENANTS',
      'TENANTS_ALLOW_DEFAULT',
      'TENANTS_ALLOW_GLOBAL_VIEWS',
      'TENANTS_SHARED_NUMBERS',
      'DYNAMIC_PAYMENT_PROCESSORS',
      'DYNAMIC_POSTAL_PROVIDERS',
      'DYNAMIC_COLLECTION_PROVIDERS',
      'FILE_STORAGE_S3_SECRET_ACCESS_KEY',
    ]) {
      expect(keys).not.toContain(excluded);
    }
  });

  it('keeps scheduler registration and process-wide clients deployment-wide', () => {
    const byKey = new Map(BILLING_SETTINGS.map((setting) => [setting.key, setting]));

    for (const key of [
      'STRIPE_SECRET_KEY',
      'STRIPE_WEBHOOK_SECRET',
      'BILLING_ACCOUNTING_ENABLED',
      'BILLING_SCHEDULER_INTERVAL',
    ]) {
      expect(byKey.get(key)?.scope).toBe('global');
    }

    for (const setting of BILLING_SETTINGS.filter((entry) => entry.category === 'background_jobs')) {
      expect(setting.scope).toBe('global');
    }
  });

  it('restricts currency settings to known ISO 4217 codes with EUR as the default', () => {
    for (const key of ['BILLING_DEFAULT_CURRENCY', 'BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY']) {
      const definition = BILLING_SETTINGS.find((setting) => setting.key === key);

      if (!definition) throw new Error(`${key} missing`);

      expect(definition.type).toBe('enum');
      expect(definition.defaultValue).toBe('EUR');
      expect(normalizeSettingValue(definition, 'EUR')).toBe('EUR');
      expect(normalizeSettingValue(definition, ' usd ')).toBe('USD');
      expect(() => normalizeSettingValue(definition, 'XYZ')).toThrow();
      expect(() => normalizeSettingValue(definition, 'XAU')).toThrow();
    }
  });
});
