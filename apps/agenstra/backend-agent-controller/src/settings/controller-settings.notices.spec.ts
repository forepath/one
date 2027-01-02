import type { SettingsNotices } from '@forepath/settings';

import { ControllerSettingsNotices } from './controller-settings.notices';

describe('ControllerSettingsNotices', () => {
  it('publishes the setting without its value', () => {
    const publish = jest.fn();
    const notices = new ControllerSettingsNotices({ publish, addListener: jest.fn() });
    const setting = {
      key: 'SMTP_PASSWORD',
      category: 'email',
      sensitive: true,
      value: 'hidden',
    } as unknown as Parameters<SettingsNotices['settingUpdated']>[0];
    const target = { level: 'global', tenantId: undefined } as const;
    const payload = { key: 'SMTP_PASSWORD', category: 'email', layer: 'instance', clientId: null, isSecret: true };

    notices.settingUpdated(setting, target, 'u1');
    notices.settingReset(setting, target, null);

    expect(publish.mock.calls).toEqual([
      ['setting.updated', { data: { ...payload, updatedByUserId: 'u1' } }],
      ['setting.deleted', { data: { ...payload, updatedByUserId: null } }],
    ]);
  });
});
