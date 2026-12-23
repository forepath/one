import { UserEntity, UsersRepository } from '@forepath/identity/backend';
import { Module, type OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { DnsZoneGrantEntity } from '../../dns/entities/dns-zone-grant.entity';
import { DnsZoneEntity } from '../../dns/entities/dns-zone.entity';
import { ServicePlanDnsZoneEntity } from '../../dns/entities/service-plan-dns-zone.entity';
import { DnsZoneGrantsRepository } from '../../dns/repositories/dns-zone-grants.repository';
import { DnsZonesRepository } from '../../dns/repositories/dns-zones.repository';
import { ServicePlanDnsZonesRepository } from '../../dns/repositories/service-plan-dns-zones.repository';
import { DnsZonesService } from '../../dns/services/dns-zones.service';
import { ReservedHostnameEntity } from '../../entities/reserved-hostname.entity';
import { ServicePlanEntity } from '../../entities/service-plan.entity';
import { SubscriptionAddonEntity } from '../../entities/subscription-addon.entity';
import { SubscriptionItemEntity } from '../../entities/subscription-item.entity';
import { SubscriptionEntity } from '../../entities/subscription.entity';
import { ReservedHostnamesRepository } from '../../repositories/reserved-hostnames.repository';
import { ServicePlansRepository } from '../../repositories/service-plans.repository';
import { SubscriptionAddonsRepository } from '../../repositories/subscription-addons.repository';
import { SubscriptionItemsRepository } from '../../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../../repositories/subscriptions.repository';
import { AddonModuleRegistryService } from '../../services/addon-module-registry.service';
import type { RegisteredContributorNestModule } from '../../utils/contributor-nest.types';

import { createBuiltinAddonModules } from './builtin-addon-modules';
import { DNS_MANAGER_MODULE_KEY } from './constants/dns-manager.constants';
import { AdminDnsManagerController } from './controllers/admin-dns-manager.controller';
import { DnsManagerController } from './controllers/dns-manager.controller';
import { DnsLabelHoldEntity } from './entities/dns-label-hold.entity';
import { DnsOwnedRecordEntity } from './entities/dns-owned-record.entity';
import { DnsLabelHoldsRepository } from './repositories/dns-label-holds.repository';
import { DnsOwnedRecordsRepository } from './repositories/dns-owned-records.repository';
import { DnsManagerModuleApi } from './services/dns-manager-module-api.service';
import { DnsManagerService } from './services/dns-manager.service';

export const DNS_MANAGER_CONTRIBUTOR_KEY = DNS_MANAGER_MODULE_KEY;

/**
 * DNS Manager add-on contributor: customer / admin DNS Manager API, label holds and the add-on module. Platform DNS
 * (zones, plan zone offers, providers, service hostnames) stays in the core; the DNS provider factory is a host
 * singleton (BillingContributorHostModule), stateless core services and repositories are provided locally.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      SubscriptionEntity,
      SubscriptionItemEntity,
      SubscriptionAddonEntity,
      ServicePlanEntity,
      ReservedHostnameEntity,
      UserEntity,
      DnsZoneEntity,
      DnsZoneGrantEntity,
      ServicePlanDnsZoneEntity,
      DnsLabelHoldEntity,
      DnsOwnedRecordEntity,
    ]),
  ],
  controllers: [DnsManagerController, AdminDnsManagerController],
  providers: [
    SubscriptionsRepository,
    SubscriptionItemsRepository,
    SubscriptionAddonsRepository,
    ServicePlansRepository,
    ReservedHostnamesRepository,
    UsersRepository,
    DnsZonesRepository,
    DnsZoneGrantsRepository,
    ServicePlanDnsZonesRepository,
    DnsLabelHoldsRepository,
    DnsOwnedRecordsRepository,
    DnsZonesService,
    DnsManagerService,
    DnsManagerModuleApi,
  ],
  exports: [DnsManagerService, DnsManagerModuleApi],
})
export class DnsManagerContributorModule implements OnModuleInit {
  constructor(
    private readonly addonModuleRegistry: AddonModuleRegistryService,
    private readonly dnsManager: DnsManagerService,
  ) {}

  onModuleInit(): void {
    for (const module of createBuiltinAddonModules({ dnsManager: this.dnsManager })) {
      this.addonModuleRegistry.register(module);
    }
  }
}

export const DNS_MANAGER_NEST_REGISTRATION: RegisteredContributorNestModule = {
  source: 'addon',
  sourceKey: DNS_MANAGER_CONTRIBUTOR_KEY,
  nestModule: DnsManagerContributorModule,
};
