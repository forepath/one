import { addonSettingsCategory } from '@forepath/decabill/backend/util-contributor-host';

import { buildProviderSettingDefinitions } from './provider-settings.utils';

describe('buildProviderSettingDefinitions', () => {
  it('files provider settings under the kind category and provider group (tenant scope by default)', () => {
    const definitions = buildProviderSettingDefinitions([
      {
        kind: 'dns',
        group: 'Example DNS',
        settings: [{ key: 'EXAMPLE_DNS_TOKEN', type: 'secret', title: 'Token', description: 'API token' }],
      },
    ]);

    expect(definitions).toEqual([
      {
        key: 'EXAMPLE_DNS_TOKEN',
        category: 'providers_dns',
        type: 'secret',
        scope: 'tenant',
        group: 'Example DNS',
        title: 'Token',
        description: 'API token',
      },
    ]);
  });

  it('refuses reserved, invalid and duplicate keys and lets the static catalog win', () => {
    const warnings: string[] = [];
    const definitions = buildProviderSettingDefinitions(
      [
        {
          kind: 'payment',
          group: 'Pay',
          settings: [
            { key: 'ENCRYPTION_KEY', type: 'secret' },
            { key: 'DATABASE_URL', type: 'string' },
            { key: 'DYNAMIC_DNS_PROVIDERS', type: 'string' },
            { key: 'lower_case', type: 'string' },
            { key: 'PAY_IMAGE', type: 'image' },
            { key: 'LETS_ENCRYPT_EMAIL', type: 'string' },
            { key: 'PAY_TOKEN', type: 'secret' },
          ],
        },
        { kind: 'postal', group: 'Other', settings: [{ key: 'PAY_TOKEN', type: 'secret' }] },
      ],
      ['LETS_ENCRYPT_EMAIL'],
      (message) => warnings.push(message),
    );

    expect(definitions.map((definition) => definition.key)).toEqual(['PAY_TOKEN']);
    expect(warnings).toHaveLength(6);
  });

  it('files each add-on module under its own category (one tab per module)', () => {
    const setting = (key: string) => ({ key, type: 'number' as const, title: key, description: key });
    const definitions = buildProviderSettingDefinitions([
      {
        kind: 'addon',
        group: 'DNS',
        moduleKey: 'dns-manager',
        settings: [setting('BILLING_DNS_MAX_DOMAINS_PER_CUSTOMER')],
      },
      { kind: 'addon', group: 'Backups', moduleKey: 'backup-manager', settings: [setting('BILLING_BACKUPS_INTERVAL')] },
    ]);
    const categoryOf = (key: string) => definitions.find((definition) => definition.key === key)?.category;

    expect(categoryOf('BILLING_DNS_MAX_DOMAINS_PER_CUSTOMER')).toBe('addons_dns-manager');
    expect(categoryOf('BILLING_BACKUPS_INTERVAL')).toBe('addons_backup-manager');
    expect(new Set(definitions.map((definition) => definition.category))).toEqual(
      new Set(['addons_dns-manager', 'addons_backup-manager']),
    );
    expect(definitions.find((definition) => definition.category === 'addons_backup-manager')?.group).toBe('Backups');
  });
});

describe('addonSettingsCategory', () => {
  it('derives a safe category id from the module key', () => {
    expect(addonSettingsCategory('container-manager')).toBe('addons_container-manager');
    expect(addonSettingsCategory(' My_Plugin.Addon ')).toBe('addons_my-plugin-addon');
    expect(addonSettingsCategory('x'.repeat(80))).toBe(`addons_${'x'.repeat(64)}`);
    expect(addonSettingsCategory('!!')).toBe('addons_-');
    expect(addonSettingsCategory('')).toBe('addons_module');
  });
});
