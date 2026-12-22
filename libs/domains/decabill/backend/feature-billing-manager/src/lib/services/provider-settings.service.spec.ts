import { ANTIVIRUS_SETTINGS } from '../contributors/antivirus/constants/antivirus.settings';
import { NETWORK_MANAGER_SETTINGS } from '../contributors/network-manager/constants/network-manager.settings';
import { addonSettingsCategory } from '../utils/provider-settings.types';

import { buildProviderSettingDefinitions } from './provider-settings.service';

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
            { key: 'STRIPE_SECRET_KEY', type: 'secret' },
            { key: 'PAY_TOKEN', type: 'secret' },
          ],
        },
        { kind: 'postal', group: 'Other', settings: [{ key: 'PAY_TOKEN', type: 'secret' }] },
      ],
      (message) => warnings.push(message),
    );

    expect(definitions.map((definition) => definition.key)).toEqual(['PAY_TOKEN']);
    expect(warnings).toHaveLength(6);
  });

  it('files each add-on module under its own category (one tab per module)', () => {
    const definitions = buildProviderSettingDefinitions([
      { kind: 'addon', group: 'Network Manager', moduleKey: 'network-manager', settings: NETWORK_MANAGER_SETTINGS },
      { kind: 'addon', group: 'Antivirus', moduleKey: 'antivirus', settings: ANTIVIRUS_SETTINGS },
    ]);
    const categoryOf = (key: string) => definitions.find((definition) => definition.key === key)?.category;

    expect(categoryOf('BILLING_NETWORK_MANAGER_COLLECT_INTERVAL')).toBe('addons_network-manager');
    expect(categoryOf('BILLING_ANTIVIRUS_COLLECT_INTERVAL')).toBe('addons_antivirus');
    expect(new Set(definitions.map((definition) => definition.category))).toEqual(
      new Set(['addons_network-manager', 'addons_antivirus']),
    );
    expect(definitions.find((definition) => definition.category === 'addons_antivirus')?.group).toBe('Antivirus');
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
