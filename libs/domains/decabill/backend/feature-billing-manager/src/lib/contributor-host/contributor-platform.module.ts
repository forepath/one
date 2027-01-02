import { FILE_LOCATIONS } from '@decabill/files-api';
import { BOOKS, BUYER_PROFILES, CURRENCY_USAGE, VAT_ID_JOBS } from '@decabill/tax-currency-api';
import {
  ADDON_CATALOG,
  ADDON_MODULES,
  ADDON_OFFERS,
  ADDON_READINESS,
  ADDRESS_EMAILS,
  AUDIT_LOG,
  COLLECTION_EMAILS,
  COLLECTION_SETTINGS,
  CURRENCY_RATES,
  CUSTOMER_DNS_ACCOUNTS,
  CUSTOMER_LANGUAGES,
  DNS_ZONE_GRANTS,
  DNS_ZONE_HOSTING,
  DNS_ZONE_OFFERS,
  DNS_ZONES,
  EVENTS,
  HOSTNAME_LEASES,
  HOSTNAME_RECORDS,
  METRIC_SAMPLES,
  ISSUER,
  NODE_AGENTS,
  NODE_EXECUTION,
  NOTICES,
  PLANS,
  SERVICE_HOSTNAMES,
  PORT_CLAIMS,
  QUICK_SEARCH_RECORDS,
  PROVIDER_CREDENTIALS,
  PROVIDERS,
  REGISTRARS,
  SERVICE_LIFECYCLE,
  SERVICE_MEASUREMENTS,
  SERVICES,
  SUBSCRIPTION_ADDONS,
  SUBSCRIPTIONS,
  USER_CONFIRMATION,
  USERS,
  TENANT_VIEWS,
} from '@forepath/decabill/backend/util-contributor-host';
import { UserEntity, UsersRepository } from '@forepath/identity/backend';
import { SEARCH_SOURCES } from '@forepath/search-index-api';
import type { AreaToken } from '@forepath/shared/shared/util-contributor-contract';
import { type ExistingProvider, Global, Module, type Type } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { CustomerCloudCredentialsService } from '../cloud-accounts/services/customer-cloud-credentials.service';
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
import { LeasedHostnameDnsService } from '../dns/services/leased-hostname-dns.service';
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
import { ServiceLifecycleEventsService } from '../lifecycle/services/service-lifecycle-events.service';
import { AddonMetricSampleEntity } from '../metrics/addon-metric-sample.entity';
import { AddonMetricSamplesRepository } from '../metrics/addon-metric-samples.repository';
import { MetricSamplesService } from '../metrics/metric-samples.service';
import { NodeAgentMetricSampleEntity } from '../node-agents/entities/node-agent-metric-sample.entity';
import { NodeAgentEntity } from '../node-agents/entities/node-agent.entity';
import { NodeAgentMetricSamplesRepository } from '../node-agents/repositories/node-agent-misc.repositories';
import { NodeAgentsRepository } from '../node-agents/repositories/node-agents.repository';
import { BillingNotificationSinkService } from '../notifications/billing-notification-sink.service';
import { VatIdValidationEnqueueAdapter } from '../queue/vat-id-validation-enqueue.adapter';
import { AddonsRepository } from '../repositories/addons.repository';
import { BillingAuditLogsRepository } from '../repositories/billing-audit-logs.repository';
import { CustomerProfilesRepository } from '../repositories/customer-profiles.repository';
import { ReservedHostnamesRepository } from '../repositories/reserved-hostnames.repository';
import { ScriptsRepository } from '../repositories/scripts.repository';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { SubscriptionAddonsRepository } from '../repositories/subscription-addons.repository';
import { SubscriptionItemsRepository } from '../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../repositories/subscriptions.repository';
import { QuickSearchRecordsService } from '../search/quick-search-records.service';
import { SearchIndexSourcesService } from '../search/search-index-sources.service';
import { AddonChildrenService } from '../services/addon-children.service';
import { AddonModuleRegistryService } from '../services/addon-module-registry.service';
import { AddonNavigationService } from '../services/addon-navigation.service';
import { AddonOfferingService } from '../services/addon-offering.service';
import { AddonRuntimeGuardService } from '../services/addon-runtime-guard.service';
import { BillingAuditLogService } from '../services/billing-audit-log.service';
import { BillingIssuerConfigService } from '../services/billing-issuer-config.service';
import { HostnameReservationService } from '../services/hostname-reservation.service';
import { NodeExecutionService } from '../services/node-execution.service';
import { TenantsGlobalViewsConfigService } from '../services/tenants-global-views-config.service';

import { AddressEmailsService } from './address-emails.service';
import { BooksService } from './books.service';
import { BuyerProfilesService } from './buyer-profiles.service';
import { ContributorEventsService } from './contributor-events.service';
import { CurrencyRatesService } from './currency-rates.service';
import { CurrencyUsageService } from './currency-usage.service';
import { CustomerLanguagesService } from './customer-languages.service';
import { RegistrarsService } from './domain-registrars/registrars.service';
import { FileLocationsService } from './file-locations/file-locations.service';
import { IssuerService } from './issuer.service';
import { NodeAgentsHostService } from './node-agents-host.service';
import { PortClaimsService } from './port-claims.service';
import { ProvidersService } from './providers.service';
import { ServiceMeasurementsService } from './service-measurements.service';
import { TenantViewsService } from './tenant-views.service';
import { UserConfirmationService } from './user-confirmation.service';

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
  offer(ADDRESS_EMAILS, AddressEmailsService),
  offer(CUSTOMER_LANGUAGES, CustomerLanguagesService),
  offer(COLLECTION_EMAILS, BillingEmailPublisher),
  offer(COLLECTION_SETTINGS, DunningConfigService),
  offer(DNS_ZONES, DnsZonesRepository),
  offer(DNS_ZONE_GRANTS, DnsZoneGrantsRepository),
  offer(DNS_ZONE_OFFERS, ServicePlanDnsZonesRepository),
  offer(DNS_ZONE_HOSTING, DnsZonesService),
  offer(CUSTOMER_DNS_ACCOUNTS, CustomerDnsAccountsService),
  offer(SERVICE_HOSTNAMES, ReservedHostnamesRepository),
  offer(HOSTNAME_LEASES, HostnameReservationService),
  offer(HOSTNAME_RECORDS, LeasedHostnameDnsService),
  offer(USERS, UsersRepository),
  offer(USER_CONFIRMATION, UserConfirmationService),
  offer(CURRENCY_RATES, CurrencyRatesService),
  offer(PROVIDER_CREDENTIALS, CustomerCloudCredentialsService),
  offer(REGISTRARS, RegistrarsService),
  offer(SERVICE_LIFECYCLE, ServiceLifecycleEventsService),
  offer(PORT_CLAIMS, PortClaimsService),
  offer(METRIC_SAMPLES, MetricSamplesService),
  offer(SERVICE_MEASUREMENTS, ServiceMeasurementsService),
  offer(PROVIDERS, ProvidersService),
  offer(NODE_AGENTS, NodeAgentsHostService),
  offer(TENANT_VIEWS, TenantViewsService),
  offer(ISSUER, IssuerService),
  offer(FILE_LOCATIONS, FileLocationsService),
  offer(BUYER_PROFILES, BuyerProfilesService),
  offer(BOOKS, BooksService),
  offer(CURRENCY_USAGE, CurrencyUsageService),
  offer(VAT_ID_JOBS, VatIdValidationEnqueueAdapter),
  offer(SEARCH_SOURCES, SearchIndexSourcesService),
  offer(QUICK_SEARCH_RECORDS, QuickSearchRecordsService),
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
      NodeAgentEntity,
      NodeAgentMetricSampleEntity,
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
    AddonNavigationService,
    AddonOfferingService,
    AddonsRepository,
    AddressEmailsService,
    BillingAuditLogService,
    BillingAuditLogsRepository,
    BillingEmailPublisher,
    BillingIssuerConfigService,
    BooksService,
    BuyerProfilesService,
    ContributorEventsService,
    CurrencyRatesService,
    CustomerCloudCredentialsService,
    CurrencyUsageService,
    CustomerDnsAccountsService,
    CustomerLanguagesService,
    CustomerProfilesRepository,
    DnsZoneGrantsRepository,
    DnsZonesRepository,
    DnsZonesService,
    DunningConfigService,
    HostnameReservationService,
    LeasedHostnameDnsService,
    ReservedHostnamesRepository,
    MetricSamplesService,
    NodeAgentMetricSamplesRepository,
    NodeAgentsHostService,
    NodeAgentsRepository,
    ProvidersService,
    RegistrarsService,
    FileLocationsService,
    IssuerService,
    QuickSearchRecordsService,
    SearchIndexSourcesService,
    ScriptsRepository,
    ServiceMeasurementsService,
    ServicePlanDnsZonesRepository,
    ServicePlansRepository,
    SubscriptionAddonsRepository,
    SubscriptionItemsRepository,
    SubscriptionsRepository,
    TenantsGlobalViewsConfigService,
    TenantViewsService,
    UserConfirmationService,
    UsersRepository,
    VatIdValidationEnqueueAdapter,
    ...PLATFORM,
  ],
  exports: PLATFORM.map(({ provide }) => provide),
})
export class ContributorPlatformModule {}
