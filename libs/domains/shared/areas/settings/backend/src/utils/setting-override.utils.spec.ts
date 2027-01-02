import { GLOBAL_SETTINGS_SCOPE } from '@forepath/shared/backend/util-settings-overrides';

import { toSettingOverride, toSettingVersion } from './setting-override.utils';

describe('setting overrides', () => {
  it('belong to the whole installation without a tenant', () => {
    expect(toSettingOverride({ settingKey: 'SMTP_HOST', value: 'mail' })).toEqual({
      scopeKey: GLOBAL_SETTINGS_SCOPE,
      settingKey: 'SMTP_HOST',
      value: 'mail',
    });
    expect(toSettingOverride({ scopeKey: 'acme', settingKey: 'SMTP_HOST', value: 'mail' }).scopeKey).toBe('acme');
  });

  it('have a version that follows the value and does not show it', () => {
    const versionOfValue = (value: string) =>
      toSettingVersion([{ scopeKey: 'acme', settingKey: 'SMTP_PASSWORD', value }], 'acme', 'SMTP_PASSWORD');

    expect(versionOfValue('one')).toBe(versionOfValue('one'));
    expect(versionOfValue('one')).not.toBe(versionOfValue('two'));
    expect(versionOfValue('one')).not.toContain('one');
    expect(versionOfValue('')).not.toBe('0');
    expect(toSettingVersion([], 'acme', 'SMTP_PASSWORD')).toBe('0');
  });
});
