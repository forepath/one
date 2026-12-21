import { UserEntity, UsersRepository } from '@forepath/identity/backend';
import { Logger, Module, type OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { BillingEmailPublisher } from '../../email/billing-email.publisher';
import { AddonEntity } from '../../entities/addon.entity';
import { BillingAuditLogEntity } from '../../entities/billing-audit-log.entity';
import { CustomerProfileEntity } from '../../entities/customer-profile.entity';
import { CustomerReferenceEntity } from '../../entities/customer-reference.entity';
import { ServicePlanEntity } from '../../entities/service-plan.entity';
import { SubscriptionAddonEntity } from '../../entities/subscription-addon.entity';
import { SubscriptionItemEntity } from '../../entities/subscription-item.entity';
import { SubscriptionEntity } from '../../entities/subscription.entity';
import { AddonsRepository } from '../../repositories/addons.repository';
import { BillingAuditLogsRepository } from '../../repositories/billing-audit-logs.repository';
import { CustomerProfilesRepository } from '../../repositories/customer-profiles.repository';
import { ServicePlansRepository } from '../../repositories/service-plans.repository';
import { SubscriptionAddonsRepository } from '../../repositories/subscription-addons.repository';
import { SubscriptionItemsRepository } from '../../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../../repositories/subscriptions.repository';
import { AddonModuleRegistryService } from '../../services/addon-module-registry.service';
import { BillingAuditLogService } from '../../services/billing-audit-log.service';
import type { RegisteredContributorNestModule } from '../../utils/contributor-nest.types';

import { createBuiltinAddonModules } from './builtin-addon-modules';
import { ANTIVIRUS_MODULE_KEY } from './constants/antivirus.constants';
import { AdminAntivirusController } from './controllers/admin-antivirus.controller';
import { AntivirusController } from './controllers/antivirus.controller';
import { AntivirusScanEntity } from './entities/antivirus-scan.entity';
import { AntivirusSummaryEntity } from './entities/antivirus-summary.entity';
import { AntivirusScansRepository } from './repositories/antivirus-scans.repository';
import { AntivirusSummariesRepository } from './repositories/antivirus-summaries.repository';
import { AntivirusCollectService } from './services/antivirus-collect.service';
import { AntivirusHostService } from './services/antivirus-host.service';
import { AntivirusSetupService } from './services/antivirus-setup.service';
import { AntivirusService } from './services/antivirus.service';

export const ANTIVIRUS_CONTRIBUTOR_KEY = ANTIVIRUS_MODULE_KEY;

/**
 * Antivirus add-on contributor (ClamAV): customer / admin API, scan history, collect job and the add-on module. Host
 * commands go through the global NodeExecutionService (agent first, SSH fallback); the threat email uses a local
 * BillingEmailPublisher (the email dispatcher is provided globally).
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      SubscriptionEntity,
      SubscriptionItemEntity,
      SubscriptionAddonEntity,
      ServicePlanEntity,
      AddonEntity,
      BillingAuditLogEntity,
      CustomerProfileEntity,
      CustomerReferenceEntity,
      UserEntity,
      AntivirusSummaryEntity,
      AntivirusScanEntity,
    ]),
  ],
  controllers: [AntivirusController, AdminAntivirusController],
  providers: [
    SubscriptionsRepository,
    SubscriptionItemsRepository,
    SubscriptionAddonsRepository,
    ServicePlansRepository,
    AddonsRepository,
    BillingAuditLogsRepository,
    BillingAuditLogService,
    CustomerProfilesRepository,
    UsersRepository,
    BillingEmailPublisher,
    AntivirusSummariesRepository,
    AntivirusScansRepository,
    AntivirusHostService,
    AntivirusSetupService,
    AntivirusService,
    AntivirusCollectService,
  ],
  exports: [AntivirusService],
})
export class AntivirusContributorModule implements OnModuleInit {
  private readonly logger = new Logger(AntivirusContributorModule.name);

  constructor(
    private readonly addonModuleRegistry: AddonModuleRegistryService,
    private readonly setupService: AntivirusSetupService,
    private readonly collectService: AntivirusCollectService,
    private readonly summariesRepository: AntivirusSummariesRepository,
    private readonly antivirusService: AntivirusService,
    private readonly addonsRepository: AddonsRepository,
  ) {}

  onModuleInit(): void {
    const modules = createBuiltinAddonModules({
      setupService: this.setupService,
      collectService: this.collectService,
      summariesRepository: this.summariesRepository,
      onSetupFailure: (subscriptionId, itemId, error) =>
        this.antivirusService.notifyCollectionFailed(subscriptionId, itemId, error),
      logWarning: (message) => this.logger.warn(message),
      readCatalogDefaults: async (addonId) => (await this.addonsRepository.findById(addonId))?.configDefaultValues,
    });

    for (const module of modules) {
      this.addonModuleRegistry.register(module);
    }
  }
}

export const ANTIVIRUS_NEST_REGISTRATION: RegisteredContributorNestModule = {
  source: 'addon',
  sourceKey: ANTIVIRUS_CONTRIBUTOR_KEY,
  nestModule: AntivirusContributorModule,
};
