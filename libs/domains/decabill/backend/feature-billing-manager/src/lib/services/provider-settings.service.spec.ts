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
});
