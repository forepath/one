import { NOTIFICATIONS_API, type NotificationsApi } from '@decabill/notifications-api';
import { IIdentityNotificationPublisher } from '@forepath/identity/backend';
import { Injectable, Inject } from '@nestjs/common';

import type { PlatformEventType } from './platform-events.types';

@Injectable()
export class PlatformEventsService implements IIdentityNotificationPublisher {
  constructor(@Inject(NOTIFICATIONS_API) private readonly events: NotificationsApi) {}

  publish(type: PlatformEventType, data: Record<string, unknown>, userId?: string): void {
    this.events.publish(type, data, userId);
  }

  publishUserCreated(data: Record<string, unknown>): void {
    this.events.publish('user.created', data);
  }

  publishUserUpdated(data: Record<string, unknown>): void {
    this.events.publish('user.updated', data);
  }

  publishUserDeleted(data: Record<string, unknown>): void {
    this.events.publish('user.deleted', data);
  }

  publishMcpSettingsUpdated(data: Record<string, unknown>): void {
    this.events.publish('mcp.settings_updated', data);
  }

  publishClientUserCreated(_data: Record<string, unknown>, _clientId: string): void {
    // Decabill does not use client-user membership webhooks.
  }

  publishClientUserDeleted(_data: Record<string, unknown>, _clientId: string): void {
    // Decabill does not use client-user membership webhooks.
  }

  /** Settings override written or reset; never the value. `tenantId` is null for the override of all tenants. */
  publishSetting(
    type: 'setting.updated' | 'setting.deleted',
    setting: { key: string; level: string; tenantId?: string | null; isSecret: boolean },
  ): void {
    this.events.publishInTenant(setting.tenantId ?? null, type, {
      key: setting.key,
      level: setting.level,
      isSecret: setting.isSecret,
    });
  }
}
