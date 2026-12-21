import { IDENTITY_NOTIFICATION_PUBLISHER, IDENTITY_USER_DELETION_GUARD } from '@forepath/identity/backend';
import { Global, Module } from '@nestjs/common';

import { BillingUserDeletionGuard } from '../auth/billing-user-deletion.guard';
import { BillingNotificationPublisher } from '../notifications/billing-notification.publisher';

import { BillingIdentityEmailBridgeModule } from './billing-identity-email-bridge.module';

/**
 * Global bridge module that wires the identity library's optional
 * `IDENTITY_NOTIFICATION_PUBLISHER` token to `BillingNotificationPublisher` and `IDENTITY_USER_DELETION_GUARD` to
 * {@link BillingUserDeletionGuard} (accounts with invoices or subscriptions cannot be deleted).
 *
 * Import this module once in `AppModule`.
 */
@Global()
@Module({
  imports: [BillingIdentityEmailBridgeModule],
  providers: [
    BillingNotificationPublisher,
    {
      provide: IDENTITY_NOTIFICATION_PUBLISHER,
      useExisting: BillingNotificationPublisher,
    },
    BillingUserDeletionGuard,
    {
      provide: IDENTITY_USER_DELETION_GUARD,
      useExisting: BillingUserDeletionGuard,
    },
  ],
  exports: [IDENTITY_NOTIFICATION_PUBLISHER, IDENTITY_USER_DELETION_GUARD, BillingNotificationPublisher],
})
export class BillingIdentityNotificationBridgeModule {}
