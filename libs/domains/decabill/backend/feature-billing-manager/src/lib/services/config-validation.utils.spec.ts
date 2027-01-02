import type { CloudProvider } from '@forepath/shared/backend/util-cloud-providers';

import { buildCloudProviderMetadata } from '../contributor-host/cloud-providers/cloud-provider.metadata';
import { validateConfigSchema } from '../utils/config-validation.utils';

describe('validateConfigSchema', () => {
  it('returns errors for missing required fields', () => {
    const errors = validateConfigSchema({ required: ['region'] }, {});

    expect(errors.length).toBe(1);
  });

  it('returns errors for invalid types', () => {
    const errors = validateConfigSchema(
      { properties: { region: { type: 'string' }, count: { type: 'number' } } },
      { region: 123, count: 'test' },
    );

    expect(errors.length).toBe(2);
  });

  it('returns no errors for valid config', () => {
    const errors = validateConfigSchema(
      {
        required: ['region'],
        properties: { region: { type: 'string' }, count: { type: 'number' }, enabled: { type: 'boolean' } },
      },
      { region: 'fsn1', count: 2, enabled: false },
    );

    expect(errors.length).toBe(0);
  });

  it('returns error when string value is not in enum', () => {
    const errors = validateConfigSchema(
      {
        properties: { region: { type: 'string', enum: ['fsn1', 'nbg1'] } },
      },
      { region: 'invalid' },
    );

    expect(errors.some((e) => e.includes('region'))).toBe(true);
  });

  it('returns no errors when string value matches enum', () => {
    const errors = validateConfigSchema(
      {
        properties: { region: { type: 'string', enum: ['fsn1', 'nbg1'] } },
      },
      { region: 'nbg1' },
    );

    expect(errors.length).toBe(0);
  });

  it('replaces a stored schema enum with the given override (registered stacks)', () => {
    const schema = { properties: { service: { type: 'string', enum: ['controller', 'manager', 'custom'] } } };
    const enumOverrides = { service: ['agenstra-controller', 'acme-stack', 'custom', 'none'] };

    expect(validateConfigSchema(schema, { service: 'acme-stack' }, { enumOverrides })).toEqual([]);
    expect(validateConfigSchema(schema, { service: 'controller' }, { enumOverrides })).toEqual([
      'Invalid value for config field service: must be one of allowed options',
    ]);
  });

  it('checks the host provider service against the registered stacks only', () => {
    const enumOverrides = { service: ['agenstra-controller', 'custom', 'none'] };

    for (const locationSetting of ['location', 'region'] as const) {
      const { configSchema: schema } = buildCloudProviderMetadata('acme', 'Acme', {
        client: class {},
        credentials: [],
        currency: 'EUR',
        defaults: { location: 'fsn1', serverType: 't1' },
        locations: { fsn1: 'Example town' },
        locationSetting,
      } as unknown as CloudProvider);

      expect(validateConfigSchema(schema, { region: 'fsn1', service: 'none' }, { enumOverrides })).not.toEqual(
        expect.arrayContaining([expect.stringContaining('service')]),
      );
      expect(validateConfigSchema(schema, { region: 'fsn1', service: 'bogus' }, { enumOverrides })).toEqual(
        expect.arrayContaining([expect.stringContaining('service')]),
      );
    }
  });
});
