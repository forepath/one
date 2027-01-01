import { UserEntity, UsersRepository } from '@forepath/identity/backend';
import { BullModule } from '@nestjs/bullmq';
import { Module, type OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AddonEntity } from '../../entities/addon.entity';
import { BillingAuditLogEntity } from '../../entities/billing-audit-log.entity';
import { CustomerProfileEntity } from '../../entities/customer-profile.entity';
import { SubscriptionAddonEntity } from '../../entities/subscription-addon.entity';
import { SubscriptionItemEntity } from '../../entities/subscription-item.entity';
import { SubscriptionEntity } from '../../entities/subscription.entity';
import { NodeAgentMetricSampleEntity } from '../../node-agents/entities/node-agent-metric-sample.entity';
import { NodeAgentEntity } from '../../node-agents/entities/node-agent.entity';
import { NodeAgentMetricSamplesRepository } from '../../node-agents/repositories/node-agent-misc.repositories';
import { NodeAgentsRepository } from '../../node-agents/repositories/node-agents.repository';
import { BillingAuditLogsRepository } from '../../repositories/billing-audit-logs.repository';
import { CustomerProfilesRepository } from '../../repositories/customer-profiles.repository';
import { SubscriptionAddonsRepository } from '../../repositories/subscription-addons.repository';
import { SubscriptionItemsRepository } from '../../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../../repositories/subscriptions.repository';
import { AddonModuleRegistryService } from '../../services/addon-module-registry.service';
import { BillingAuditLogService } from '../../services/billing-audit-log.service';
import type { RegisteredContributorNestModule } from '../../utils/contributor-nest.types';

import { createBuiltinAddonModules } from './builtin-addon-modules';
import { ALERT_DELIVERY_QUEUE_NAME, ALERT_MODULE_KEY } from './constants/alert-manager.constants';
import { AdminAlertServiceController } from './controllers/admin-alert-service.controller';
import { AdminAlertsController } from './controllers/admin-alerts.controller';
import { AlertServiceController } from './controllers/alert-service.controller';
import { AlertsController } from './controllers/alerts.controller';
import { ALERT_ENTITIES } from './entities/alert-manager.entities';
import { AlertChannelsRepository, AlertCountersRepository } from './repositories/alert-channels.repository';
import { AlertDeliveriesRepository, AlertIncidentsRepository } from './repositories/alert-incidents.repository';
import { AlertPresetsRepository } from './repositories/alert-presets.repository';
import { AlertRulesRepository } from './repositories/alert-rules.repository';
import { AlertServicesRepository } from './repositories/alert-services.repository';
import { AlertAccessService } from './services/alert-access.service';
import { AlertChannelsService } from './services/alert-channels.service';
import { AlertDatasetsService } from './services/alert-datasets.service';
import { AlertDeliveryService } from './services/alert-delivery.service';
import { AlertEmailService } from './services/alert-email.service';
import { AlertEvaluatorService } from './services/alert-evaluator.service';
import { AlertEventsService } from './services/alert-events.service';
import { AlertIncidentsService } from './services/alert-incidents.service';
import { AlertLifecycleService } from './services/alert-lifecycle.service';
import { AlertLimitsService } from './services/alert-limits.service';
import { AlertPresetsService } from './services/alert-presets.service';
import { AlertRulesService } from './services/alert-rules.service';

export const ALERT_MANAGER_CONTRIBUTOR_KEY = ALERT_MODULE_KEY;

/** Alerts add-on contributor: rules, channels, presets, history, and server metrics where no node agent reports them. */
@Module({
  imports: [
    // Options (connection, prefix) come from the application's queue setup.
    BullModule.registerQueue({ name: ALERT_DELIVERY_QUEUE_NAME }),
    TypeOrmModule.forFeature([
      SubscriptionEntity,
      SubscriptionItemEntity,
      SubscriptionAddonEntity,
      AddonEntity,
      BillingAuditLogEntity,
      CustomerProfileEntity,
      UserEntity,
      NodeAgentEntity,
      NodeAgentMetricSampleEntity,
      ...ALERT_ENTITIES,
    ]),
  ],
  controllers: [AlertsController, AlertServiceController, AdminAlertsController, AdminAlertServiceController],
  providers: [
    SubscriptionsRepository,
    SubscriptionItemsRepository,
    SubscriptionAddonsRepository,
    BillingAuditLogsRepository,
    BillingAuditLogService,
    CustomerProfilesRepository,
    UsersRepository,
    NodeAgentsRepository,
    NodeAgentMetricSamplesRepository,
    AlertChannelsRepository,
    AlertCountersRepository,
    AlertPresetsRepository,
    AlertRulesRepository,
    AlertIncidentsRepository,
    AlertDeliveriesRepository,
    AlertServicesRepository,
    AlertAccessService,
    AlertEventsService,
    AlertEmailService,
    AlertLimitsService,
    AlertDeliveryService,
    AlertChannelsService,
    AlertDatasetsService,
    AlertIncidentsService,
    AlertRulesService,
    AlertPresetsService,
    AlertEvaluatorService,
    AlertLifecycleService,
  ],
  exports: [AlertDeliveryService],
})
export class AlertManagerContributorModule implements OnModuleInit {
  constructor(
    private readonly addonModuleRegistry: AddonModuleRegistryService,
    private readonly lifecycle: AlertLifecycleService,
    private readonly evaluator: AlertEvaluatorService,
  ) {}

  onModuleInit(): void {
    for (const module of createBuiltinAddonModules({ lifecycle: this.lifecycle, evaluator: this.evaluator })) {
      this.addonModuleRegistry.register(module);
    }
  }
}

export const ALERT_MANAGER_NEST_REGISTRATION: RegisteredContributorNestModule = {
  source: 'addon',
  sourceKey: ALERT_MANAGER_CONTRIBUTOR_KEY,
  nestModule: AlertManagerContributorModule,
};
