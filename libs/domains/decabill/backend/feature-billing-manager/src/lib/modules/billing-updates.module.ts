import { ensureAdmin } from '@forepath/decabill/backend/util-billing-access';
import { assertPatScopes, getUserFromRequest, type RequestWithUser } from '@forepath/identity/backend';
import { getTenantIdOrDefault, UpdatesModule } from '@forepath/shared/backend';
import { Module } from '@nestjs/common';

import { PlatformEventsService } from '../notifications/platform/platform-events.service';
import type { PlatformEventType } from '../notifications/platform/platform-events.types';

import { BillingIdentityNotificationBridgeModule } from './billing-identity-notification-bridge.module';

let notificationPublisherRef: PlatformEventsService | null = null;

export const billingUpdatesModule = UpdatesModule.register({
  applicationId: 'decabill',
  productScope: 'decabill',
  serviceName: 'billing-manager',
  controllerPath: 'admin/billing/updates',
  resolveScopeKey: () => getTenantIdOrDefault(),
  assertAdmin: (req) => {
    const userInfo = getUserFromRequest(req as RequestWithUser);

    ensureAdmin(userInfo);
    assertPatScopes(userInfo, 'updates:admin');
  },
  publishNotification: (type, data) => {
    notificationPublisherRef?.publish(type as PlatformEventType, data);
  },
});

@Module({
  imports: [BillingIdentityNotificationBridgeModule, billingUpdatesModule],
  providers: [
    {
      provide: 'BILLING_UPDATES_NOTIFICATION_WIRE',
      useFactory: (publisher: PlatformEventsService) => {
        notificationPublisherRef = publisher;

        return true;
      },
      inject: [PlatformEventsService],
    },
  ],
  exports: [billingUpdatesModule],
})
export class BillingUpdatesModule {}
