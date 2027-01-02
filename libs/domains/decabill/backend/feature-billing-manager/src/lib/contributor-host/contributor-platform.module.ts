import {
  ADDON_CATALOG,
  ADDON_MODULES,
  ADDON_OFFERS,
  ADDON_READINESS,
  AUDIT_LOG,
  COLLECTION_EMAILS,
  COLLECTION_SETTINGS,
  EVENTS,
  NODE_EXECUTION,
  NOTICES,
  PLANS,
  SERVICES,
  SUBSCRIPTION_ADDONS,
  SUBSCRIPTIONS,
} from '@forepath/decabill/backend/util-contributor-host';
import { UserEntity, UsersRepository } from '@forepath/identity/backend';
import type { AreaToken } from '@forepath/shared/shared/util-contributor-contract';
import { type ExistingProvider, Global, Module, type Type } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { BillingContributorHostModule } from '../contributors/billing-contributor-host.module';
import { DunningConfigService } from '../dunning/services/dunning-config.service';
import { BillingEmailPublisher } from '../email/billing-email.publisher';
import { AddonEntity } from '../entities/addon.entity';
import { BillingAuditLogEntity } from '../entities/billing-audit-log.entity';
import { CustomerProfileEntity } from '../entities/customer-profile.entity';
import { CustomerReferenceEntity } from '../entities/customer-reference.entity';
import { ScriptEntity } from '../entities/script.entity';
import { ServicePlanEntity } from '../entities/service-plan.entity';
import { SubscriptionAddonEntity } from '../entities/subscription-addon.entity';
import { SubscriptionItemEntity } from '../entities/subscription-item.entity';
import { SubscriptionEntity } from '../entities/subscription.entity';
import { BillingNotificationSinkService } from '../notifications/billing-notification-sink.service';
import { AddonsRepository } from '../repositories/addons.repository';
import { BillingAuditLogsRepository } from '../repositories/billing-audit-logs.repository';
import { CustomerProfilesRepository } from '../repositories/customer-profiles.repository';
import { ScriptsRepository } from '../repositories/scripts.repository';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { SubscriptionAddonsRepository } from '../repositories/subscription-addons.repository';
import { SubscriptionItemsRepository } from '../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../repositories/subscriptions.repository';
import { AddonChildrenService } from '../services/addon-children.service';
import { AddonModuleRegistryService } from '../services/addon-module-registry.service';
import { AddonOfferingService } from '../services/addon-offering.service';
import { AddonRuntimeGuardService } from '../services/addon-runtime-guard.service';
import { BillingAuditLogService } from '../services/billing-audit-log.service';
import { NodeExecutionService } from '../services/node-execution.service';

import { ContributorEventsService } from './contributor-events.service';

/** The compiler checks that the service offers everything that the host API promises. */
const offer = <T>(token: AreaToken<T>, service: Type<T>): ExistingProvider => ({
  provide: token,
  useExisting: service,
});
const PLATFORM = [
  offer(SERVICES, SubscriptionItemsRepository),
  offer(SUBSCRIPTIONS, SubscriptionsRepository),
  offer(SUBSCRIPTION_ADDONS, SubscriptionAddonsRepository),
  offer(PLANS, ServicePlansRepository),
  offer(ADDON_CATALOG, AddonsRepository),
  offer(ADDON_MODULES, AddonModuleRegistryService),
  offer(ADDON_OFFERS, AddonOfferingService),
  offer(ADDON_READINESS, AddonRuntimeGuardService),
  offer(NODE_EXECUTION, NodeExecutionService),
  offer(AUDIT_LOG, BillingAuditLogService),
  offer(EVENTS, ContributorEventsService),
  offer(NOTICES, BillingNotificationSinkService),
  offer(COLLECTION_EMAILS, BillingEmailPublisher),
  offer(COLLECTION_SETTINGS, DunningConfigService),
];

/** The side of the host API that contributors inject. They only see the tokens, never the classes behind them. */
@Global()
@Module({
  imports: [
    BillingContributorHostModule,
    TypeOrmModule.forFeature([
      AddonEntity,
      BillingAuditLogEntity,
      CustomerProfileEntity,
      CustomerReferenceEntity,
      ScriptEntity,
      ServicePlanEntity,
      SubscriptionAddonEntity,
      SubscriptionEntity,
      SubscriptionItemEntity,
      UserEntity,
    ]),
  ],
  providers: [
    AddonChildrenService,
    AddonOfferingService,
    AddonsRepository,
    BillingAuditLogService,
    BillingAuditLogsRepository,
    BillingEmailPublisher,
    ContributorEventsService,
    CustomerProfilesRepository,
    DunningConfigService,
    ScriptsRepository,
    ServicePlansRepository,
    SubscriptionAddonsRepository,
    SubscriptionItemsRepository,
    SubscriptionsRepository,
    UsersRepository,
    ...PLATFORM,
  ],
  exports: PLATFORM.map(({ provide }) => provide),
})
export class ContributorPlatformModule {}
