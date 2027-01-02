import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { defineSettings, type SettingsOf } from './define-settings';
import {
  registerSettingDefinitions,
  resetSettingsOverridesRegistryForTests,
  setSettingsOverride,
} from './settings-overrides.registry';

const SETTINGS = defineSettings('offers', {
  validDays: {
    env: 'TEST_OFFER_VALID_DAYS',
    type: 'integer',
    default: 30,
    min: 1,
    max: 365,
    category: 'offers',
    scope: 'tenant',
    title: 'Validity',
    description: 'How long an offer is valid.',
  },
  rate: { env: 'TEST_OFFER_RATE', type: 'number', description: 'Rate' },
  active: { env: 'TEST_OFFER_ACTIVE', type: 'boolean', default: true, description: 'On' },
  strict: { env: 'TEST_OFFER_STRICT', type: 'boolean', default: false, description: 'Strict' },
  hosts: { env: 'TEST_OFFER_HOSTS', type: 'list', default: ['a'], description: 'Hosts' },
  mode: { env: 'TEST_OFFER_MODE', type: 'enum', options: ['fast', 'slow'], default: 'fast', description: 'Mode' },
  name: { env: 'TEST_OFFER_NAME', type: 'string', description: 'Name' },
  key: { env: 'TEST_OFFER_KEY', type: 'secret', default: '', defaultLabel: 'none', category: 'x', description: 'Key' },
  size: {
    env: 'TEST_OFFER_SIZE',
    type: 'string',
    default: '1kb',
    description: 'Size',
    parse: (raw) => Number.parseInt(raw ?? '0', 10) * 1024,
  },
});
const { values } = SETTINGS;
const set = (name: string, value: string): void => {
  process.env[`TEST_OFFER_${name}`] = value;
};

describe('defineSettings', () => {
  afterEach(() => {
    for (const { env } of SETTINGS.variables) delete process.env[env];

    resetSettingsOverridesRegistryForTests();
  });

  it('keeps an empty value only where it is an answer', () => {
    const signing = defineSettings('x', {
      signers: {
        env: 'TEST_OFFER_SIGNERS',
        type: 'text',
        default: 'ours',
        emptyCounts: true,
        category: 'x',
        description: 'Signers',
      },
    });

    expect(signing.values.signers).toBe('ours');
    set('SIGNERS', ' ');
    set('MODE', ' ');
    expect(signing.values.signers).toBe('');
    expect(values.mode).toBe('fast');
    expect(signing.definitions[0]).toMatchObject({ key: 'TEST_OFFER_SIGNERS', defaultValue: 'ours' });
    expect(signing.definitions[0]).not.toHaveProperty('emptyCounts');
    delete process.env['TEST_OFFER_SIGNERS'];
  });

  it('uses the defaults for missing and empty values', () => {
    set('VALID_DAYS', ' ');
    expect({ ...values }).toEqual({
      validDays: 30,
      rate: undefined,
      active: true,
      strict: false,
      hosts: ['a'],
      mode: 'fast',
      name: undefined,
      key: '',
      size: 1024,
    });
  });

  it('reads the values again on every access', () => {
    set('VALID_DAYS', '14');
    expect(values.validDays).toBe(14);
    set('VALID_DAYS', '15');
    expect(values.validDays).toBe(15);
  });

  it('keeps numbers inside their limits', () => {
    for (const [raw, expected] of [
      ['0', 30],
      ['abc', 30],
      ['999', 365],
      ['7.9', 7],
    ] as const) {
      set('VALID_DAYS', raw);
      expect(values.validDays).toBe(expected);
    }

    set('RATE', '0.25');
    expect(values.rate).toBe(0.25);
  });

  it('changes a boolean only with the exact opposite', () => {
    set('ACTIVE', 'no');
    set('STRICT', '1');
    expect([values.active, values.strict]).toEqual([true, false]);
    set('ACTIVE', 'FALSE');
    set('STRICT', 'true');
    expect([values.active, values.strict]).toEqual([false, true]);
  });

  it('reads lists, choices, texts and own formats', () => {
    set('HOSTS', ' b, ,c ');
    set('MODE', 'other');
    set('NAME', ' x ');
    set('SIZE', '2kb');
    expect([values.hosts, values.mode, values.name, values.size]).toEqual([['b', 'c'], 'fast', 'x', 2048]);
  });

  it('follows overrides for all tenants and for one', () => {
    registerSettingDefinitions(SETTINGS.definitions);
    set('VALID_DAYS', '10');
    setSettingsOverride('__global__', 'TEST_OFFER_VALID_DAYS', '20');
    setSettingsOverride('acme', 'TEST_OFFER_VALID_DAYS', '40');
    expect(values.validDays).toBe(20);
    expect(runWithTenantId('acme', () => values.validDays)).toBe(40);
  });

  it('describes the settings page and the documentation', () => {
    expect(SETTINGS.definitions).toEqual([
      {
        key: 'TEST_OFFER_VALID_DAYS',
        category: 'offers',
        type: 'integer',
        scope: 'tenant',
        min: 1,
        max: 365,
        defaultValue: '30',
        title: 'Validity',
        description: 'How long an offer is valid.',
      },
      {
        key: 'TEST_OFFER_KEY',
        category: 'x',
        type: 'secret',
        scope: 'global',
        defaultValue: 'none',
        description: 'Key',
      },
    ]);
    expect(SETTINGS.variables).toHaveLength(9);
    expect(SETTINGS.variables[1]).toEqual({
      env: 'TEST_OFFER_RATE',
      type: 'number',
      description: 'Rate',
      defaultValue: undefined,
    });
  });

  it('can be injected', () => {
    const injected: SettingsOf<typeof SETTINGS> = SETTINGS.provider.useValue;
    const days: number = injected.validDays;
    const mode: 'fast' | 'slow' = injected.mode;

    expect([days, mode]).toEqual([30, 'fast']);
    expect(SETTINGS.provider.provide).toBe(SETTINGS.token);
  });

  it('refuses a variable that is used twice, and a tenant setting nobody could change', () => {
    const text = { env: 'TEST_A', type: 'string', description: 'A' } as const;

    expect(() => defineSettings('a', { x: text, y: text })).toThrow("The settings of 'a' contain TEST_A twice");
    expect(() => defineSettings('a', { x: { ...text, scope: 'tenant' } })).toThrow('needs a category');
  });
});
