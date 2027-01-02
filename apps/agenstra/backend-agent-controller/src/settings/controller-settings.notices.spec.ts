import type { AgenstraNotificationPublisher } from '@forepath/agenstra/backend/feature-agent-controller';
import type { SettingsNotices } from '@forepath/settings';

import { ControllerSettingsNotices } from './controller-settings.notices';

describe('ControllerSettingsNotices', () => {
  it('publishes the setting without its value', () => {
    const publishSetting = jest.fn();
    const notices = new ControllerSettingsNotices({ publishSetting } as unknown as AgenstraNotificationPublisher);
    const setting = {
      key: 'SMTP_PASSWORD',
      category: 'email',
      sensitive: true,
      value: 'hidden',
    } as unknown as Parameters<SettingsNotices['settingUpdated']>[0];
    const target = { level: 'global', tenantId: undefined } as const;
    const payload = { key: 'SMTP_PASSWORD', category: 'email', layer: 'instance', isSecret: true };

    notices.settingUpdated(setting, target, 'u1');
    notices.settingReset(setting, target, null);

    expect(publishSetting.mock.calls).toEqual([
      ['setting.updated', { ...payload, updatedByUserId: 'u1' }],
      ['setting.deleted', { ...payload, updatedByUserId: null }],
    ]);
  });
});
