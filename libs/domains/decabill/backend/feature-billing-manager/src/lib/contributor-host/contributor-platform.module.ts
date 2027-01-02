import { FILE_LOCATIONS } from '@decabill/files-api';
import {
  ADDON_CATALOG,
  ADDON_MODULES,
  ADDON_OFFERS,
  ADDON_READINESS,
  AUDIT_LOG,
  COLLECTION_EMAILS,
  COLLECTION_SETTINGS,
  CUSTOMER_DNS_ACCOUNTS,
  DNS_ZONE_GRANTS,
  DNS_ZONE_HOSTING,
  DNS_ZONE_OFFERS,
  DNS_ZONES,
  EVENTS,
  METRIC_SAMPLES,
  ISSUER,
  NODE_EXECUTION,
  NOTICES,
  PLANS,
  SERVICE_HOSTNAMES,
  PORT_CLAIMS,
  SERVICES,
  SUBSCRIPTION_ADDONS,
  SUBSCRIPTIONS,
  USERS,
  TENANT_VIEWS,
} from '@forepath/decabill/backend/util-contributor-host';
import { UserEntity, UsersRepository } from '@forepath/identity/backend';
import type { AreaToken } from '@forepath/shared/shared/util-contributor-contract';
import { type ExistingProvider, Global, Module, type Type } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { BillingContributorHostModule } from '../contributors/billing-contributor-host.module';
import { CustomerDnsAccountEntity } from '../dns/entities/customer-dns-account.entity';
import { DnsZoneGrantEntity } from '../dns/entities/dns-zone-grant.entity';
import { DnsZoneEntity } from '../dns/entities/dns-zone.entity';
import { ServicePlanDnsZoneEntity } from '../dns/entities/service-plan-dns-zone.entity';
import { DnsZoneGrantsRepository } from '../dns/repositories/dns-zone-grants.repository';
import { DnsZonesRepository } from '../dns/repositories/dns-zones.repository';
import { ServicePlanDnsZonesRepository } from '../dns/repositories/service-plan-dns-zones.repository';
import { CustomerDnsAccountsService } from '../dns/services/customer-dns-accounts.service';
import { DnsZonesService } from '../dns/services/dns-zones.service';
import { DunningConfigService } from '../dunning/services/dunning-config.service';
import { BillingEmailPublisher } from '../email/billing-email.publisher';
import { AddonEntity } from '../entities/addon.entity';
import { BillingAuditLogEntity } from '../entities/billing-audit-log.entity';
import { CustomerProfileEntity } from '../entities/customer-profile.entity';
import { CustomerReferenceEntity } from '../entities/customer-reference.entity';
import { ReservedHostnameEntity } from '../entities/reserved-hostname.entity';
import { ScriptEntity } from '../entities/script.entity';
import { ServicePlanEntity } from '../entities/service-plan.entity';
import { SubscriptionAddonEntity } from '../entities/subscription-addon.entity';
import { SubscriptionItemEntity } from '../entities/subscription-item.entity';
import { SubscriptionEntity } from '../entities/subscription.entity';
import { AddonMetricSampleEntity } from '../metrics/addon-metric-sample.entity';
import { AddonMetricSamplesRepository } from '../metrics/addon-metric-samples.repository';
import { MetricSamplesService } from '../metrics/metric-samples.service';
import { BillingNotificationSinkService } from '../notifications/billing-notification-sink.service';
import { AddonsRepository } from '../repositories/addons.repository';
import { BillingAuditLogsRepository } from '../repositories/billing-audit-logs.repository';
import { CustomerProfilesRepository } from '../repositories/customer-profiles.repository';
import { ReservedHostnamesRepository } from '../repositories/reserved-hostnames.repository';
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
import { TenantsGlobalViewsConfigService } from '../services/tenants-global-views-config.service';

import { ContributorEventsService } from './contributor-events.service';
import { FileLocationsService } from './file-locations/file-locations.service';
import { IssuerService } from './issuer.service';
import { PortClaimsService } from './port-claims.service';
import { TenantViewsService } from './tenant-views.service';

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
  offer(DNS_ZONES, DnsZonesRepository),
  offer(DNS_ZONE_GRANTS, DnsZoneGrantsRepository),
  offer(DNS_ZONE_OFFERS, ServicePlanDnsZonesRepository),
  offer(DNS_ZONE_HOSTING, DnsZonesService),
  offer(CUSTOMER_DNS_ACCOUNTS, CustomerDnsAccountsService),
  offer(SERVICE_HOSTNAMES, ReservedHostnamesRepository),
  offer(USERS, UsersRepository),
  offer(PORT_CLAIMS, PortClaimsService),
  offer(METRIC_SAMPLES, MetricSamplesService),
  offer(TENANT_VIEWS, TenantViewsService),
  offer(ISSUER, IssuerService),
  offer(FILE_LOCATIONS, FileLocationsService),
];

/** The side of the host API that contributors inject. They only see the tokens, never the classes behind them. */
@Global()
@Module({
  imports: [
    BillingContributorHostModule,
    TypeOrmModule.forFeature([
      AddonEntity,
      AddonMetricSampleEntity,
      BillingAuditLogEntity,
      CustomerDnsAccountEntity,
      CustomerProfileEntity,
      CustomerReferenceEntity,
      DnsZoneEntity,
      DnsZoneGrantEntity,
      ReservedHostnameEntity,
      ScriptEntity,
      ServicePlanDnsZoneEntity,
      ServicePlanEntity,
      SubscriptionAddonEntity,
      SubscriptionEntity,
      SubscriptionItemEntity,
      UserEntity,
    ]),
  ],
  providers: [
    AddonChildrenService,
    AddonMetricSamplesRepository,
    AddonOfferingService,
    AddonsRepository,
    BillingAuditLogService,
    BillingAuditLogsRepository,
    BillingEmailPublisher,
    ContributorEventsService,
    CustomerDnsAccountsService,
    CustomerProfilesRepository,
    DnsZoneGrantsRepository,
    DnsZonesRepository,
    DnsZonesService,
    DunningConfigService,
    ReservedHostnamesRepository,
    MetricSamplesService,
    FileLocationsService,
    IssuerService,
    ScriptsRepository,
    ServicePlanDnsZonesRepository,
    ServicePlansRepository,
    SubscriptionAddonsRepository,
    SubscriptionItemsRepository,
    SubscriptionsRepository,
    TenantsGlobalViewsConfigService,
    TenantViewsService,
    UsersRepository,
    ...PLATFORM,
  ],
  exports: PLATFORM.map(({ provide }) => provide),
})
export class ContributorPlatformModule {}
