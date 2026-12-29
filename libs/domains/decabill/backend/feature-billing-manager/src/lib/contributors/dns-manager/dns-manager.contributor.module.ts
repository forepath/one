import { UserEntity, UsersRepository } from '@forepath/identity/backend';
import { Module, type OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { CustomerDnsAccountEntity } from '../../dns/entities/customer-dns-account.entity';
import { DnsZoneGrantEntity } from '../../dns/entities/dns-zone-grant.entity';
import { DnsZoneEntity } from '../../dns/entities/dns-zone.entity';
import { ServicePlanDnsZoneEntity } from '../../dns/entities/service-plan-dns-zone.entity';
import { DnsZoneGrantsRepository } from '../../dns/repositories/dns-zone-grants.repository';
import { DnsZonesRepository } from '../../dns/repositories/dns-zones.repository';
import { ServicePlanDnsZonesRepository } from '../../dns/repositories/service-plan-dns-zones.repository';
import { CustomerDnsAccountsService } from '../../dns/services/customer-dns-accounts.service';
import { DnsZonesService } from '../../dns/services/dns-zones.service';
import { BillingEmailPublisher } from '../../email/billing-email.publisher';
import { AddonEntity } from '../../entities/addon.entity';
import { CustomerProfileEntity } from '../../entities/customer-profile.entity';
import { ReservedHostnameEntity } from '../../entities/reserved-hostname.entity';
import { ServicePlanEntity } from '../../entities/service-plan.entity';
import { SubscriptionAddonEntity } from '../../entities/subscription-addon.entity';
import { SubscriptionItemEntity } from '../../entities/subscription-item.entity';
import { SubscriptionEntity } from '../../entities/subscription.entity';
import { AddonsRepository } from '../../repositories/addons.repository';
import { CustomerProfilesRepository } from '../../repositories/customer-profiles.repository';
import { ReservedHostnamesRepository } from '../../repositories/reserved-hostnames.repository';
import { ServicePlansRepository } from '../../repositories/service-plans.repository';
import { SubscriptionAddonsRepository } from '../../repositories/subscription-addons.repository';
import { SubscriptionItemsRepository } from '../../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../../repositories/subscriptions.repository';
import { AddonModuleRegistryService } from '../../services/addon-module-registry.service';
import type { RegisteredContributorNestModule } from '../../utils/contributor-nest.types';

import { createBuiltinAddonModules } from './builtin-addon-modules';
import { DNS_MANAGER_MODULE_KEY } from './constants/dns-manager.constants';
import { AdminDnsDomainsController } from './controllers/admin-dns-domains.controller';
import { AdminDnsManagerController } from './controllers/admin-dns-manager.controller';
import { DnsDomainsController } from './controllers/dns-domains.controller';
import { DnsManagerController } from './controllers/dns-manager.controller';
import { DnsLabelHoldEntity } from './entities/dns-label-hold.entity';
import { DnsOwnedRecordEntity } from './entities/dns-owned-record.entity';
import { DnsRecordCleanupEntity } from './entities/dns-record-cleanup.entity';
import { DnsLabelHoldsRepository } from './repositories/dns-label-holds.repository';
import { DnsOwnedRecordsRepository } from './repositories/dns-owned-records.repository';
import { DnsRecordCleanupsRepository } from './repositories/dns-record-cleanups.repository';
import { DnsDomainChecksService } from './services/dns-domain-checks.service';
import { DnsDomainsService } from './services/dns-domains.service';
import { DnsManagerModuleApi } from './services/dns-manager-module-api.service';
import { DnsManagerService } from './services/dns-manager.service';
import { DnsOwnDomainsService } from './services/dns-own-domains.service';
import { DnsRecordsService } from './services/dns-records.service';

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
      AddonEntity,
      CustomerProfileEntity,
      ServicePlanEntity,
      ReservedHostnameEntity,
      UserEntity,
      DnsZoneEntity,
      CustomerDnsAccountEntity,
      DnsZoneGrantEntity,
      ServicePlanDnsZoneEntity,
      DnsLabelHoldEntity,
      DnsOwnedRecordEntity,
      DnsRecordCleanupEntity,
    ]),
  ],
  controllers: [DnsManagerController, AdminDnsManagerController, DnsDomainsController, AdminDnsDomainsController],
  providers: [
    SubscriptionsRepository,
    SubscriptionItemsRepository,
    SubscriptionAddonsRepository,
    AddonsRepository,
    CustomerProfilesRepository,
    BillingEmailPublisher,
    ServicePlansRepository,
    ReservedHostnamesRepository,
    UsersRepository,
    DnsZonesRepository,
    DnsZoneGrantsRepository,
    ServicePlanDnsZonesRepository,
    DnsLabelHoldsRepository,
    DnsOwnedRecordsRepository,
    DnsRecordCleanupsRepository,
    CustomerDnsAccountsService,
    DnsZonesService,
    DnsRecordsService,
    DnsOwnDomainsService,
    DnsManagerService,
    DnsDomainsService,
    DnsDomainChecksService,
    DnsManagerModuleApi,
  ],
  exports: [DnsManagerService, DnsManagerModuleApi],
})
export class DnsManagerContributorModule implements OnModuleInit {
  constructor(
    private readonly addonModuleRegistry: AddonModuleRegistryService,
    private readonly dnsManager: DnsManagerService,
    private readonly domains: DnsDomainsService,
    private readonly checks: DnsDomainChecksService,
  ) {}

  onModuleInit(): void {
    for (const module of createBuiltinAddonModules({
      dnsManager: this.dnsManager,
      domains: this.domains,
      checks: this.checks,
    })) {
      this.addonModuleRegistry.register(module);
    }
  }
}

export const DNS_MANAGER_NEST_REGISTRATION: RegisteredContributorNestModule = {
  source: 'addon',
  sourceKey: DNS_MANAGER_CONTRIBUTOR_KEY,
  nestModule: DnsManagerContributorModule,
};
