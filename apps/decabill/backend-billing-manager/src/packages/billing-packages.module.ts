import {
  BillingAuditLogEntity,
  BillingAuditLogsRepository,
  BillingSettingsOverrideEntity,
  BillingSettingsOverridesRepository,
  TenantsGlobalViewsConfigService,
} from '@forepath/decabill/backend/feature-billing-manager';
import { UserEntity, UsersRepository } from '@forepath/identity/backend';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

const PROVIDERS = [
  BillingAuditLogsRepository,
  BillingSettingsOverridesRepository,
  TenantsGlobalViewsConfigService,
  UsersRepository,
];

/** What the page of the installed packages needs from Decabill. */
@Module({
  imports: [TypeOrmModule.forFeature([BillingAuditLogEntity, BillingSettingsOverrideEntity, UserEntity])],
  providers: PROVIDERS,
  exports: PROVIDERS,
})
export class BillingPackagesModule {}
