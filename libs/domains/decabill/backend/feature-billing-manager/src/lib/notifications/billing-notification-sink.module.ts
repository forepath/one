import { UserEntity } from '@forepath/identity/backend';
import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { CustomerProfileEntity } from '../entities/customer-profile.entity';
import { SubscriptionItemEntity } from '../entities/subscription-item.entity';
import { SubscriptionEntity } from '../entities/subscription.entity';
import { CustomerProfilesRepository } from '../repositories/customer-profiles.repository';
import { SubscriptionItemsRepository } from '../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../repositories/subscriptions.repository';

import { BillingInAppAudienceService } from './billing-in-app-audience.service';
import { BillingNotificationSinkService } from './billing-notification-sink.service';

/**
 * Module sink and live-notification audience (global, re-exported by the contributor host): first-party contributor
 * modules inject `BillingNotificationSinkService` to publish `addon.notice` without choosing recipients.
 */
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([SubscriptionEntity, SubscriptionItemEntity, CustomerProfileEntity, UserEntity])],
  providers: [
    SubscriptionsRepository,
    SubscriptionItemsRepository,
    CustomerProfilesRepository,
    BillingInAppAudienceService,
    BillingNotificationSinkService,
  ],
  exports: [BillingInAppAudienceService, BillingNotificationSinkService],
})
export class BillingNotificationSinkModule {}
