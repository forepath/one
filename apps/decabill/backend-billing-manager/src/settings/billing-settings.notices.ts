import { SETTING_DELETED_EVENT, SETTING_UPDATED_EVENT } from '@decabill/platform-api';
import { EVENTS, type EventsApi } from '@forepath/decabill/backend/util-contributor-host';
import type { SettingsNotices, SettingsTarget } from '@forepath/settings';
import { runWithTenantId } from '@forepath/shared/backend';
import { Inject, Injectable } from '@nestjs/common';

type Setting = Parameters<SettingsNotices['settingUpdated']>[0];

/** Events say which setting has changed, never to what. */
@Injectable()
export class BillingSettingsNotices implements SettingsNotices {
  constructor(@Inject(EVENTS) private readonly events: EventsApi) {}

  settingUpdated(setting: Setting, target: SettingsTarget): void {
    this.publish(SETTING_UPDATED_EVENT, setting, target);
  }

  settingReset(setting: Setting, target: SettingsTarget): void {
    this.publish(SETTING_DELETED_EVENT, setting, target);
  }

  /** The event of a tenant goes to its own webhooks, also when somebody else has changed the setting. */
  private publish(type: string, { key, sensitive }: Setting, { level, tenantId }: SettingsTarget): void {
    const send = (): void => this.events.publish(type, { tenantId: tenantId ?? null, key, level, isSecret: sensitive });

    if (tenantId) runWithTenantId(tenantId, send);
    else send();
  }
}
