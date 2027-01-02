import {
  GLOBAL_SETTINGS_SCOPE,
  registerSettingDefinitions,
  replaceSettingsOverrides,
  resetSettingsOverridesRegistryForTests,
  type SettingsOverrideRecord,
} from '@forepath/shared/backend/util-settings-overrides';

import { confirmationsSetting, PackageConfirmations, readConfirmations } from './package-confirmations';

const KEY = 'ACME_CONTRIBUTORS_CONFIRMED';

describe('confirmations of packages', () => {
  const rows: SettingsOverrideRecord[] = [];
  const store = {
    findAll: async () => rows,
    upsert: jest.fn(async (record: SettingsOverrideRecord) => {
      rows.splice(0, rows.length, record);
    }),
    remove: jest.fn(),
  };

  beforeEach(() => {
    rows.length = 0;
    process.env[KEY] = 'AAA, bbb';
    resetSettingsOverridesRegistryForTests();
    registerSettingDefinitions([confirmationsSetting('ACME')]);
  });

  afterEach(() => delete process.env[KEY]);

  it('counts those of the configuration and of the console', () => {
    replaceSettingsOverrides([{ scopeKey: GLOBAL_SETTINGS_SCOPE, settingKey: KEY, value: 'ccc' }]);

    expect([...readConfirmations('ACME')]).toEqual(['aaa', 'bbb', 'ccc']);
  });

  it('works without any', () => {
    delete process.env[KEY];

    expect(readConfirmations('ACME').size).toBe(0);
  });

  it('keeps earlier ones and who gave it, without copying the configuration', async () => {
    const confirmations = new PackageConfirmations(store, 'ACME');

    await confirmations.add('ccc', 'user-1');
    await confirmations.add('ddd', 'user-2');
    await confirmations.add('ddd', 'user-2');

    expect(store.upsert).toHaveBeenLastCalledWith(
      { scopeKey: GLOBAL_SETTINGS_SCOPE, settingKey: KEY, value: 'ccc,ddd' },
      'user-2',
    );
    expect([...(await confirmations.list())]).toEqual(['aaa', 'bbb', 'ccc', 'ddd']);
  });
});
