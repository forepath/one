import { UserEntity, UsersRepository } from '@forepath/identity/backend';
import { Module, type OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { BillingEmailPublisher } from '../../email/billing-email.publisher';
import { AddonEntity } from '../../entities/addon.entity';
import { BillingAuditLogEntity } from '../../entities/billing-audit-log.entity';
import { CustomerProfileEntity } from '../../entities/customer-profile.entity';
import { SubscriptionAddonEntity } from '../../entities/subscription-addon.entity';
import { SubscriptionItemEntity } from '../../entities/subscription-item.entity';
import { SubscriptionEntity } from '../../entities/subscription.entity';
import { AddonsRepository } from '../../repositories/addons.repository';
import { BillingAuditLogsRepository } from '../../repositories/billing-audit-logs.repository';
import { CustomerProfilesRepository } from '../../repositories/customer-profiles.repository';
import { SubscriptionAddonsRepository } from '../../repositories/subscription-addons.repository';
import { SubscriptionItemsRepository } from '../../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../../repositories/subscriptions.repository';
import { AddonModuleRegistryService } from '../../services/addon-module-registry.service';
import { BillingAuditLogService } from '../../services/billing-audit-log.service';
import type { RegisteredContributorNestModule } from '../../utils/contributor-nest.types';
import { ApplicationStoreContributorModule } from '../application-store/application-store.contributor.module';
import { ContainerManagerContributorModule } from '../container-manager/container-manager.contributor.module';

import { createBuiltinAddonModules } from './builtin-addon-modules';
import { BACKUP_MODULE_KEY } from './constants/backup-manager.constants';
import { AdminBackupServiceController } from './controllers/admin-backup-service.controller';
import { AdminBackupsController } from './controllers/admin-backups.controller';
import { BackupServiceController } from './controllers/backup-service.controller';
import { BackupsController } from './controllers/backups.controller';
import { BACKUP_ENTITIES } from './entities/backup-manager.entities';
import { BackupPlansRepository } from './repositories/backup-plans.repository';
import { BackupRestoresRepository } from './repositories/backup-restores.repository';
import { BackupRunsRepository } from './repositories/backup-runs.repository';
import { BackupSetsRepository } from './repositories/backup-sets.repository';
import { BackupTargetsRepository } from './repositories/backup-targets.repository';
import { BackupAccessService } from './services/backup-access.service';
import { BackupEventsService } from './services/backup-events.service';
import { BackupHostService } from './services/backup-host.service';
import { BackupLifecycleService } from './services/backup-lifecycle.service';
import { BackupPlansService } from './services/backup-plans.service';
import { BackupRestoresService } from './services/backup-restores.service';
import { BackupRunnerService } from './services/backup-runner.service';
import { BackupRunsService } from './services/backup-runs.service';
import { BackupSetupService } from './services/backup-setup.service';
import { BackupTargetsService } from './services/backup-targets.service';

export const BACKUP_MANAGER_CONTRIBUTOR_KEY = BACKUP_MODULE_KEY;

/**
 * Backups add-on contributor: targets, plans, backups and restores. Reads Compose projects, volumes and applications
 * through the module APIs of the Containers add-on and the Application Store when those are active.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      SubscriptionEntity,
      SubscriptionItemEntity,
      SubscriptionAddonEntity,
      AddonEntity,
      BillingAuditLogEntity,
      CustomerProfileEntity,
      UserEntity,
      ...BACKUP_ENTITIES,
    ]),
    ContainerManagerContributorModule,
    ApplicationStoreContributorModule,
  ],
  controllers: [BackupsController, BackupServiceController, AdminBackupsController, AdminBackupServiceController],
  providers: [
    SubscriptionsRepository,
    SubscriptionItemsRepository,
    SubscriptionAddonsRepository,
    AddonsRepository,
    BillingAuditLogsRepository,
    BillingAuditLogService,
    CustomerProfilesRepository,
    UsersRepository,
    BillingEmailPublisher,
    BackupTargetsRepository,
    BackupPlansRepository,
    BackupSetsRepository,
    BackupRunsRepository,
    BackupRestoresRepository,
    BackupAccessService,
    BackupHostService,
    BackupEventsService,
    BackupSetupService,
    BackupRunnerService,
    BackupTargetsService,
    BackupPlansService,
    BackupRunsService,
    BackupRestoresService,
    BackupLifecycleService,
  ],
})
export class BackupManagerContributorModule implements OnModuleInit {
  constructor(
    private readonly addonModuleRegistry: AddonModuleRegistryService,
    private readonly lifecycle: BackupLifecycleService,
  ) {}

  onModuleInit(): void {
    for (const module of createBuiltinAddonModules({ lifecycle: this.lifecycle })) {
      this.addonModuleRegistry.register(module);
    }
  }
}

export const BACKUP_MANAGER_NEST_REGISTRATION: RegisteredContributorNestModule = {
  source: 'addon',
  sourceKey: BACKUP_MANAGER_CONTRIBUTOR_KEY,
  nestModule: BackupManagerContributorModule,
};
