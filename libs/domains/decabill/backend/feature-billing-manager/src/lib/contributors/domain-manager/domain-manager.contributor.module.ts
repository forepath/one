import { UserEntity, UsersRepository } from '@forepath/identity/backend';
import { Module, type OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { CustomerCloudCredentialsService } from '../../cloud-accounts/services/customer-cloud-credentials.service';
import { BillingEmailPublisher } from '../../email/billing-email.publisher';
import { BillingAuditLogEntity } from '../../entities/billing-audit-log.entity';
import { CustomerProfileEntity } from '../../entities/customer-profile.entity';
import { CustomerReferenceEntity } from '../../entities/customer-reference.entity';
import { ServicePlanEntity } from '../../entities/service-plan.entity';
import { SubscriptionItemEntity } from '../../entities/subscription-item.entity';
import { SubscriptionEntity } from '../../entities/subscription.entity';
import { BillingAuditLogsRepository } from '../../repositories/billing-audit-logs.repository';
import { CustomerProfilesRepository } from '../../repositories/customer-profiles.repository';
import { ServicePlansRepository } from '../../repositories/service-plans.repository';
import { SubscriptionItemsRepository } from '../../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../../repositories/subscriptions.repository';
import { AddonModuleRegistryService } from '../../services/addon-module-registry.service';
import { BillingAuditLogService } from '../../services/billing-audit-log.service';
import type { RegisteredContributorNestModule } from '../../utils/contributor-nest.types';
import { DnsManagerContributorModule } from '../dns-manager/dns-manager.contributor.module';

import { createBuiltinAddonModules } from './builtin-addon-modules';
import { DOMAIN_MODULE_KEY } from './constants/domain-manager.constants';
import { AdminDomainsController } from './controllers/admin-domains.controller';
import { DomainsController } from './controllers/domains.controller';
import { DOMAIN_MANAGER_ENTITIES } from './entities/domain-manager.entities';
import { DomainContactsRepository } from './repositories/domain-contacts.repository';
import { DomainOperationsRepository } from './repositories/domain-operations.repository';
import { DomainRegistrarStatesRepository } from './repositories/domain-registrar-states.repository';
import { DomainTldsRepository } from './repositories/domain-tlds.repository';
import { DomainsRepository } from './repositories/domains.repository';
import { DomainContactsService } from './services/domain-contacts.service';
import { DomainEventsService } from './services/domain-events.service';
import { DomainLifecycleService } from './services/domain-lifecycle.service';
import { DomainOrderingService } from './services/domain-ordering.service';
import { DomainRegistrarsService } from './services/domain-registrars.service';
import { DomainTldsService } from './services/domain-tlds.service';
import { DomainZonesService } from './services/domain-zones.service';
import { DomainsService } from './services/domains.service';

export const DOMAIN_MANAGER_CONTRIBUTOR_KEY = DOMAIN_MODULE_KEY;

/** Domain add-on contributor: domains and contacts of customers, independent of the registrar. */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      SubscriptionEntity,
      SubscriptionItemEntity,
      ServicePlanEntity,
      BillingAuditLogEntity,
      CustomerProfileEntity,
      CustomerReferenceEntity,
      UserEntity,
      ...DOMAIN_MANAGER_ENTITIES,
    ]),
    DnsManagerContributorModule,
  ],
  controllers: [DomainsController, AdminDomainsController],
  providers: [
    SubscriptionsRepository,
    SubscriptionItemsRepository,
    ServicePlansRepository,
    BillingAuditLogsRepository,
    BillingAuditLogService,
    CustomerProfilesRepository,
    UsersRepository,
    BillingEmailPublisher,
    CustomerCloudCredentialsService,
    DomainsRepository,
    DomainContactsRepository,
    DomainOperationsRepository,
    DomainTldsRepository,
    DomainRegistrarStatesRepository,
    DomainRegistrarsService,
    DomainTldsService,
    DomainContactsService,
    DomainEventsService,
    DomainZonesService,
    DomainLifecycleService,
    DomainOrderingService,
    DomainsService,
  ],
})
export class DomainManagerContributorModule implements OnModuleInit {
  constructor(
    private readonly addonModuleRegistry: AddonModuleRegistryService,
    private readonly domains: DomainsService,
    private readonly lifecycle: DomainLifecycleService,
    private readonly ordering: DomainOrderingService,
    private readonly tlds: DomainTldsService,
  ) {}

  onModuleInit(): void {
    for (const module of createBuiltinAddonModules({
      domains: this.domains,
      lifecycle: this.lifecycle,
      ordering: this.ordering,
      tlds: this.tlds,
    })) {
      this.addonModuleRegistry.register(module);
    }
  }
}

export const DOMAIN_MANAGER_NEST_REGISTRATION: RegisteredContributorNestModule = {
  source: 'addon',
  sourceKey: DOMAIN_MANAGER_CONTRIBUTOR_KEY,
  nestModule: DomainManagerContributorModule,
};
