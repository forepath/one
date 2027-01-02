import { AdminBackordersController } from '../../controllers/admin-backorders.controller';
import { AdminSubscriptionItemsController } from '../../controllers/admin-subscription-items.controller';
import { AdminSubscriptionMetersController } from '../../controllers/admin-subscription-meters.controller';
import { AdminSubscriptionReferencesController } from '../../controllers/admin-subscription-references.controller';
import { BackordersController } from '../../controllers/backorders.controller';
import { PublicWithdrawalController } from '../../controllers/public-withdrawal.controller';
import { SubscriptionItemsController } from '../../controllers/subscription-items.controller';
import { SubscriptionsController } from '../../controllers/subscriptions.controller';
import { BackorderEntity } from '../../entities/backorder.entity';
import { PublicWithdrawalRequestEntity } from '../../entities/public-withdrawal-request.entity';
import { SubscriptionAddonEntity } from '../../entities/subscription-addon.entity';
import { SubscriptionConfigChangeEntity } from '../../entities/subscription-config-change.entity';
import { SubscriptionItemEntity } from '../../entities/subscription-item.entity';
import { SubscriptionNumberSequenceEntity } from '../../entities/subscription-number-sequence.entity';
import { SubscriptionEntity } from '../../entities/subscription.entity';
import { BackordersRepository } from '../../repositories/backorders.repository';
import { PublicWithdrawalRequestsRepository } from '../../repositories/public-withdrawal-requests.repository';
import { SubscriptionAddonsRepository } from '../../repositories/subscription-addons.repository';
import { SubscriptionConfigChangesRepository } from '../../repositories/subscription-config-changes.repository';
import { SubscriptionItemsRepository } from '../../repositories/subscription-items.repository';
import { SubscriptionNumberSequencesRepository } from '../../repositories/subscription-number-sequences.repository';
import { SubscriptionsRepository } from '../../repositories/subscriptions.repository';
import { AddonLifecycleService } from '../../services/addon-lifecycle.service';
import { AdminBackordersService } from '../../services/admin-backorders.service';
import { BackorderRetryJobHandler } from '../../services/backorder-retry.job-handler';
import { BackorderService } from '../../services/backorder.service';
import { PublicWithdrawalService } from '../../services/public-withdrawal.service';
import { SubscriptionBillingJobHandler } from '../../services/subscription-billing.job-handler';
import { SubscriptionChargePeriodService } from '../../services/subscription-charge-period.service';
import { SubscriptionConfigChangeBillingService } from '../../services/subscription-config-change-billing.service';
import { SubscriptionConfigChangeJobHandler } from '../../services/subscription-config-change.job-handler';
import { SubscriptionConfigChangeService } from '../../services/subscription-config-change.service';
import { SubscriptionCurrencyPricingService } from '../../services/subscription-currency-pricing.service';
import { SubscriptionExpirationJobHandler } from '../../services/subscription-expiration.job-handler';
import { SubscriptionInstantCancelJobHandler } from '../../services/subscription-instant-cancel.job-handler';
import { SubscriptionItemUpdateJobHandler } from '../../services/subscription-item-update.job-handler';
import { SubscriptionPeriodChargeService } from '../../services/subscription-period-charge.service';
import { SubscriptionProvisioningJobHandler } from '../../services/subscription-provisioning.job-handler';
import { SubscriptionReferencesService } from '../../services/subscription-references.service';
import { SubscriptionRenewalReminderJobHandler } from '../../services/subscription-renewal-reminder.job-handler';
import { SubscriptionSetupFeeService } from '../../services/subscription-setup-fee.service';
import { SubscriptionTeardownService } from '../../services/subscription-teardown.service';
import { SubscriptionWithdrawalJobHandler } from '../../services/subscription-withdrawal.job-handler';
import { SubscriptionService } from '../../services/subscription.service';
import { WithdrawalRefundService } from '../../services/withdrawal-refund.service';
import { ServerTeardownService } from '../../subscriptions/services/server-teardown.service';
import { SubscriptionItemServerService } from '../../subscriptions/services/subscription-item-server.service';
import type { AreaModuleParts } from '../types/area-module-parts.types';

/** Parts of the billing module for subscriptions. */
export const SUBSCRIPTIONS_PARTS = {
  controllers: {
    withdrawals: [PublicWithdrawalController],
    subscriptions: [SubscriptionItemsController, SubscriptionsController, BackordersController],
    backorders: [AdminBackordersController],
    administration: [AdminSubscriptionItemsController, AdminSubscriptionMetersController],
    references: [AdminSubscriptionReferencesController],
  },
  entities: {
    subscriptions: [
      SubscriptionAddonEntity,
      SubscriptionEntity,
      SubscriptionConfigChangeEntity,
      SubscriptionItemEntity,
    ],
    numbers: [SubscriptionNumberSequenceEntity],
    backorders: [BackorderEntity],
    withdrawals: [PublicWithdrawalRequestEntity],
  },
  providers: [
    BackorderService,
    BackorderRetryJobHandler,
    WithdrawalRefundService,
    ServerTeardownService,
    SubscriptionTeardownService,
    SubscriptionPeriodChargeService,
    SubscriptionSetupFeeService,
    AddonLifecycleService,
    SubscriptionCurrencyPricingService,
    SubscriptionChargePeriodService,
    SubscriptionItemServerService,
    SubscriptionService,
    SubscriptionConfigChangeService,
    SubscriptionConfigChangeBillingService,
    PublicWithdrawalService,
    AdminBackordersService,
    SubscriptionReferencesService,
    SubscriptionBillingJobHandler,
    SubscriptionExpirationJobHandler,
    SubscriptionWithdrawalJobHandler,
    SubscriptionInstantCancelJobHandler,
    SubscriptionProvisioningJobHandler,
    SubscriptionConfigChangeJobHandler,
    SubscriptionRenewalReminderJobHandler,
    SubscriptionItemUpdateJobHandler,
    BackordersRepository,
    SubscriptionNumberSequencesRepository,
    SubscriptionAddonsRepository,
    SubscriptionConfigChangesRepository,
    SubscriptionItemsRepository,
    SubscriptionsRepository,
    PublicWithdrawalRequestsRepository,
  ],
  exports: [
    ServerTeardownService,
    SubscriptionCurrencyPricingService,
    BackorderService,
    BackorderRetryJobHandler,
    SubscriptionItemServerService,
    SubscriptionService,
    SubscriptionConfigChangeService,
    SubscriptionConfigChangeBillingService,
    PublicWithdrawalService,
    SubscriptionBillingJobHandler,
    SubscriptionExpirationJobHandler,
    SubscriptionWithdrawalJobHandler,
    SubscriptionInstantCancelJobHandler,
    SubscriptionProvisioningJobHandler,
    SubscriptionConfigChangeJobHandler,
    SubscriptionRenewalReminderJobHandler,
    SubscriptionItemUpdateJobHandler,
    BackordersRepository,
    SubscriptionItemsRepository,
    SubscriptionsRepository,
    PublicWithdrawalRequestsRepository,
  ],
} satisfies AreaModuleParts;
