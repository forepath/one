import { AgenstraNotificationPublisher } from '@forepath/agenstra/backend/feature-agent-controller';
import type { SettingsNotices } from '@forepath/settings';
import { Injectable } from '@nestjs/common';

type Setting = Parameters<SettingsNotices['settingUpdated']>[0];
type Target = Parameters<SettingsNotices['settingUpdated']>[1];

/** Events say which setting has changed, never to what. */
@Injectable()
export class ControllerSettingsNotices implements SettingsNotices {
  constructor(private readonly publisher: AgenstraNotificationPublisher) {}

  settingUpdated(setting: Setting, _target: Target, userId: string | null): void {
    this.publish('setting.updated', setting, userId);
  }

  settingReset(setting: Setting, _target: Target, userId: string | null): void {
    this.publish('setting.deleted', setting, userId);
  }

  private publish(type: 'setting.updated' | 'setting.deleted', setting: Setting, userId: string | null): void {
    this.publisher.publishSetting(type, {
      key: setting.key,
      category: setting.category,
      layer: 'instance',
      isSecret: setting.sensitive,
      updatedByUserId: userId,
    });
  }
}
