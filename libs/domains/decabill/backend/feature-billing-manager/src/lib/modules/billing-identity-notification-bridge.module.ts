import { IDENTITY_NOTIFICATION_PUBLISHER } from '@forepath/identity/backend';
import { Global, Module } from '@nestjs/common';

import { NotificationServicesModule } from '../notifications/notification-services.module';
import { PlatformEventsService } from '../notifications/platform/platform-events.service';

import { BillingIdentityEmailBridgeModule } from './billing-identity-email-bridge.module';

/**
 * Binds the optional `IDENTITY_NOTIFICATION_PUBLISHER` of the identity library to {@link PlatformEventsService}.
 * Import this module once in `AppModule`.
 */
@Global()
@Module({
  imports: [BillingIdentityEmailBridgeModule, NotificationServicesModule],
  providers: [{ provide: IDENTITY_NOTIFICATION_PUBLISHER, useExisting: PlatformEventsService }],
  exports: [IDENTITY_NOTIFICATION_PUBLISHER],
})
export class BillingIdentityNotificationBridgeModule {}
