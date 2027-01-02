import { AGENSTRA_EVENTS, type AgenstraEventsApi } from '@agenstra/notifications-api';
import { type SettingEventType, toSettingEvent } from '@forepath/agenstra/backend/feature-agent-controller';
import type { SettingsNotices } from '@forepath/settings';
import { Inject, Injectable } from '@nestjs/common';

type Setting = Parameters<SettingsNotices['settingUpdated']>[0];
type Target = Parameters<SettingsNotices['settingUpdated']>[1];

/** Events say which setting has changed, never to what. */
@Injectable()
export class ControllerSettingsNotices implements SettingsNotices {
  constructor(@Inject(AGENSTRA_EVENTS) private readonly events: AgenstraEventsApi<SettingEventType>) {}

  settingUpdated(setting: Setting, _target: Target, userId: string | null): void {
    this.publish('setting.updated', setting, userId);
  }

  settingReset(setting: Setting, _target: Target, userId: string | null): void {
    this.publish('setting.deleted', setting, userId);
  }

  private publish(type: SettingEventType, setting: Setting, userId: string | null): void {
    this.events.publish(
      type,
      toSettingEvent({
        key: setting.key,
        category: setting.category,
        layer: 'instance',
        isSecret: setting.sensitive,
        updatedByUserId: userId,
      }),
    );
  }
}
