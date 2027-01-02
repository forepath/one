import { areaApi, areaToken } from '@forepath/shared/shared/util-contributor-contract';

import type { QuickSearchRecordsApi } from '../search/quick-search.types';

import type { NodeExecutionApi } from './node-execution.types';
import type {
  AddonCatalogApi,
  AddonModulesApi,
  AddonOffersApi,
  AddonReadinessApi,
  AddressEmailsApi,
  AuditLogApi,
  CollectionEmailsApi,
  CollectionSettingsApi,
  CurrencyRatesApi,
  CustomerLanguagesApi,
  EventsApi,
  MetricSamplesApi,
  IssuerApi,
  NoticesApi,
  PlansApi,
  PortClaimsApi,
  ProviderCredentialsApi,
  RegistrarsApi,
  ServiceLifecycleApi,
  ServicesApi,
  SubscriptionAddonsApi,
  SubscriptionsApi,
  TenantViewsApi,
} from './platform-api.types';

/** What contributors can inject from Decabill: `@Inject(SERVICES) private readonly services: ServicesApi`. */
export const SERVICES = areaToken<ServicesApi>('decabill', 'services');
export const SUBSCRIPTIONS = areaToken<SubscriptionsApi>('decabill', 'subscriptions');
export const SUBSCRIPTION_ADDONS = areaToken<SubscriptionAddonsApi>('decabill', 'subscription-addons');
export const PLANS = areaToken<PlansApi>('decabill', 'plans');
export const ADDON_CATALOG = areaToken<AddonCatalogApi>('decabill', 'addon-catalog');
export const ADDON_MODULES = areaToken<AddonModulesApi>('decabill', 'addon-modules');
export const ADDON_OFFERS = areaToken<AddonOffersApi>('decabill', 'addon-offers');
export const ADDON_READINESS = areaToken<AddonReadinessApi>('decabill', 'addon-readiness');
export const NODE_EXECUTION = areaToken<NodeExecutionApi>('decabill', 'node-execution');
export const AUDIT_LOG = areaToken<AuditLogApi>('decabill', 'audit-log');
export const EVENTS = areaToken<EventsApi>('decabill', 'events');
export const ADDRESS_EMAILS = areaToken<AddressEmailsApi>('decabill', 'address-emails');
export const CUSTOMER_LANGUAGES = areaToken<CustomerLanguagesApi>('decabill', 'customer-languages');
export const COLLECTION_EMAILS = areaToken<CollectionEmailsApi>('decabill', 'collection-emails');
export const COLLECTION_SETTINGS = areaToken<CollectionSettingsApi>('decabill', 'collection-settings');
export const PORT_CLAIMS = areaToken<PortClaimsApi>('decabill', 'port-claims');
export const METRIC_SAMPLES = areaToken<MetricSamplesApi>('decabill', 'metric-samples');
export const TENANT_VIEWS = areaToken<TenantViewsApi>('decabill', 'tenant-views');
export const CURRENCY_RATES = areaToken<CurrencyRatesApi>('decabill', 'currency-rates');
export const PROVIDER_CREDENTIALS = areaToken<ProviderCredentialsApi>('decabill', 'provider-credentials');
export const REGISTRARS = areaToken<RegistrarsApi>('decabill', 'registrars');
export const SERVICE_LIFECYCLE = areaToken<ServiceLifecycleApi>('decabill', 'service-lifecycle');
export const ISSUER = areaToken<IssuerApi>('decabill', 'issuer');
export const QUICK_SEARCH_RECORDS = areaToken<QuickSearchRecordsApi>('decabill', 'quick-search-records');
/** The area `notifications` offers it. */
export const NOTICES = areaApi<NoticesApi>('notifications', 1, 'notices');
