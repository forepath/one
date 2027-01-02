import type { AddonLifecycleContext, AddonReadiness, BillingAddonModule } from '../addons/addon-module.types';
import type { ServicePlanInfo } from '../addons/service-plan-info.types';
import type { DomainRegistrarApi } from '../domains/domain-registrar.types';
import type { MetricChart } from '../metrics/service-metrics.types';
import type {
  BillingModuleNotice,
  BillingModuleNoticeResolution,
  BillingNotificationSink,
} from '../notices/billing-notification-sink.types';
import type { PortClaim } from '../servers/port-claims.types';
import type { ProvisioningCredentials } from '../servers/provider-env-defaults.utils';

import type {
  AddonRecord,
  CustomerProviderAccountRecord,
  PlanRecord,
  ServiceRecord,
  SubscriptionAddonRecord,
  SubscriptionRecord,
} from './service-records.types';

/** All of these only see the current tenant. */
export interface ServicesApi {
  findByIdAndSubscriptionId(id: string, subscriptionId: string): Promise<ServiceRecord | null>;
  /** With subscription, plan and service type. */
  findByIdWithRelations(id: string): Promise<ServiceRecord | null>;
  /** With their subscription, whatever their state. */
  findByIdsWithSubscription(ids: readonly string[]): Promise<ServiceRecord[]>;
  findBySubscriptionIds(subscriptionIds: string[]): Promise<ServiceRecord[]>;
  /** Ids of the services that a customer has now, sorted by the name they are shown with. */
  findServiceIdsOfUser(userId: string): Promise<string[]>;
  /** Services of a customer with subscription, plan and service type, whatever their state. */
  findServicesByIds(userId: string, ids: string[]): Promise<ServiceRecord[]>;
  /** Services of a customer that have a server and the add-on, with subscription and plan. */
  findLiveProvisionedWithActiveModule(userId: string, moduleKey: string, limit?: number): Promise<ServiceRecord[]>;
  /** The same for all customers, without suspended services. Ordered by id. */
  findAllRunningWithActiveModule(moduleKey: string): Promise<ServiceRecord[]>;
  /** All services that have a server and can be reached over SSH. */
  findLiveProvisionedWithSshKey(): Promise<ServiceRecord[]>;
  /** A suspended service blocks changes of customers to the whole subscription. */
  hasSuspendedItem(subscriptionId: string): Promise<boolean>;
}

export interface SubscriptionsApi {
  findById(id: string): Promise<SubscriptionRecord | null>;
  findByIdOrThrow(id: string): Promise<SubscriptionRecord>;
}

export interface SubscriptionAddonsApi {
  /** With the add-on of the catalog. */
  findActiveBySubscriptionId(subscriptionId: string): Promise<SubscriptionAddonRecord[]>;
  findActiveModuleRowsForUser(userId: string, moduleKey: string): Promise<SubscriptionAddonRecord[]>;
}

export interface PlansApi {
  findByIdOrThrow(id: string): Promise<PlanRecord>;
  /** All plans that can be ordered, with their service type. */
  findAllActiveWithServiceType(): Promise<ServicePlanInfo[]>;
  /** Only for plans whose prices follow the provider. */
  update(id: string, prices: PlanBasePrices): Promise<unknown>;
}

/** Net prices of a period in EUR without margins. */
export interface PlanBasePrices {
  basePrice: string;
  /** `null`: the first period costs as much as the others. */
  firstBasePrice: string | null;
}

/** The add-ons as the administrators have set them up. */
export interface AddonCatalogApi {
  findById(id: string): Promise<AddonRecord | null>;
  findByModuleKey(moduleKey: string): Promise<AddonRecord[]>;
}

/** The add-ons that are part of this installation. */
export interface AddonModulesApi {
  get(key: string): BillingAddonModule | undefined;
  has(key: string): boolean;
}

/** Which add-ons customers can get. */
export interface AddonOffersApi {
  findAvailableModuleKeys(userId: string, candidates: readonly string[]): Promise<string[]>;
  findOfferedModuleKeys(candidates: readonly string[]): Promise<string[]>;
  /** Refuses the request (403) when the customer cannot get the add-on. */
  assertAvailable(userId: string, moduleKey: string): Promise<void>;
}

export interface AddonWhenReadyOptions {
  /** Give up after this long and return the last state (default 30 min). */
  timeoutMs?: number;
  /** Poll interval (default 15 s). */
  intervalMs?: number;
  /** Extra lifecycle context passed to `readiness` (addon id/key, provider, …). */
  context?: Partial<AddonLifecycleContext>;
  signal?: AbortSignal;
}

/** Whether another add-on of the same service is ready. */
export interface AddonReadinessApi {
  readinessOf(
    subscriptionId: string,
    subscriptionItemId: string | undefined,
    moduleKey: string,
    context?: Partial<AddonLifecycleContext>,
  ): Promise<AddonReadiness>;
  /** Waits for it. Only for background work, never in a request. */
  whenReady(
    subscriptionId: string,
    subscriptionItemId: string | undefined,
    moduleKey: string,
    options?: AddonWhenReadyOptions,
  ): Promise<AddonReadiness>;
}

export interface AuditEntry {
  process: string;
  level: 'info' | 'warn' | 'error';
  message: string;
  userId?: string;
  correlationId?: string;
  /** Ids and states. Never secrets. */
  context?: Record<string, unknown>;
}

export interface AuditLogApi {
  log(entry: AuditEntry): Promise<void>;
}

/** What the email of an event needs besides its texts. */
export interface EventEmailDetails {
  /** The email goes to its owner. */
  subscription: Pick<SubscriptionRecord, 'userId' | 'number'>;
  planName: string;
  /** Values for the template. Never secrets, paths or texts of others. */
  context: Record<string, string>;
}

/** An email about something that belongs to a customer and to no subscription. */
export interface CustomerEventEmailDetails {
  userId: string;
  /** Dates are written in the language of the customer. */
  context: Record<string, string | true | Date>;
}

/** Sends events to webhooks, to the consoles and by email. */
export interface EventsApi {
  /**
   * Never secrets in `data`. `userId` is the customer it is about. The email only goes out when the event declares one
   * and the details are given.
   */
  publish(
    type: string,
    data: Record<string, unknown>,
    userId?: string,
    email?: EventEmailDetails | CustomerEventEmailDetails,
  ): void;
  /**
   * The problem that an event reported is over, and no other event says so: its open messages turn resolved. `data` needs
   * the fields of the `resolveKey` of the event.
   */
  resolve(type: string, data: Record<string, unknown>): Promise<void>;
}

export interface AddressEmail {
  /** The email goes to exactly this address, whatever the customer has set for emails. */
  to: string;
  language: EmailLanguage;
  /** Identifies what the email is about in the logs. */
  correlationId: string;
  /** Values for the template. */
  context: Record<string, unknown>;
}

/** Emails to addresses that a contributor keeps itself. */
export interface AddressEmailsApi {
  /** Sends the email that the event declares. Throws when it cannot be queued. */
  send(eventType: string, email: AddressEmail): Promise<void>;
}

export type EmailLanguage = 'en' | 'de';

/** The language in which customers get emails. */
export interface CustomerLanguagesApi {
  /** Without a choice of the customer it is the default of the installation. */
  getLanguage(userId: string): Promise<EmailLanguage>;
}

/** Emails about unpaid claims that somebody else takes over. */
export interface CollectionEmailsApi {
  /** Sends the case file to the agency. The answer is `false` when it could not be queued. */
  publishCollectionCaseFile(details: {
    to: string;
    agencyName: string | null;
    caseNumber: string;
    invoiceNumber: string | null;
    claimTotal: number;
    currency: string;
    pdfStorageKey: string;
    jsonStorageKey: string;
    correlationId: string;
  }): Promise<boolean>;
}

/** What the operator entered about the agency. */
export interface CollectionSettingsApi {
  getCollectionConfig(): { readonly agencyName: string | null; readonly agencyEmail: string | null };
}

export interface BillingModuleConditionSignal {
  state: 'raised' | 'resolved';
  moduleKey: string;
  code: string;
  subscriptionId: string;
  itemId: string;
  /** What the module says about it (only `raised`). */
  message?: BillingModuleNotice['defaultMessage'];
}

/** Notices about the state of a service. */
export interface NoticesApi {
  forModule(moduleKey: string, defaults?: { subscriptionId?: string; itemId?: string }): BillingNotificationSink;
  /** Observes the conditions of all services. Returns a function that ends it. */
  onCondition(listener: (signal: BillingModuleConditionSignal) => Promise<void>): () => void;
  /** Ends a condition that started with an event, and reports the recovery. */
  resolveServiceCondition(
    moduleKey: string,
    resolveKey: string,
    input: {
      subscriptionId?: string;
      itemId?: string;
      recoveryCode: string;
      recovery?: BillingModuleNoticeResolution['recovery'];
    },
  ): Promise<number>;
  /** Something changed that tasks for people depend on, so consoles load them again. */
  signalStateChange(tenantId?: string): void;
  /** Observes those changes. Returns a function that ends it. */
  onStateChange(listener: (tenantId: string) => void): () => void;
}

/** Ports that contributors take on servers, see the contribution `portClaims`. */
export interface PortClaimsApi {
  /** Claims of all contributors except the one that asks. */
  listClaimsOfOthers(ownKey: string, serviceId: string): Promise<PortClaim[]>;
}

/** One value that was measured on a server. */
export interface MetricSample {
  chartKey: string;
  chartTitle: string;
  unit: string;
  seriesKey: string;
  seriesLabel: string;
  value: number;
  collectedAt: Date;
}

/** The add-on of a service that measured something. */
export interface MetricSampleTarget {
  subscriptionId: string;
  itemId: string;
  subscriptionAddonId: string;
}

/** Keeps measured values for charts. The host removes old ones. */
export interface MetricSamplesApi {
  addSamples(target: MetricSampleTarget, samples: readonly MetricSample[]): Promise<void>;
  /** Charts of the values in a period, or `null` without values. */
  findCharts(
    target: Pick<MetricSampleTarget, 'itemId' | 'subscriptionAddonId'>,
    from: Date,
    to: Date,
  ): Promise<MetricChart[] | null>;
}

/** Who may look at the data of other tenants. */
export interface TenantViewsApi {
  /** Whether people of this tenant may see all tenants. */
  isGlobalViewsAllowed(tenantId: string): boolean;
  /** The tenant to show: the wished one if that is allowed, and without a wish the tenant of the request. */
  resolveViewTenant(viewTenantId?: string | null): string;
}

/** Exchange rates for prices in other currencies. */
export interface CurrencyRatesApi {
  /** Units of `currency` per 1 EUR today. `null` when there is no rate of the last 14 days. */
  findRatePerEuro(currency: string): Promise<number | null>;
}

/** What decides which account at the provider is used. */
export interface ProviderAccountSubject {
  /** An account of the customer. Without one it is the account of the operator. */
  customerCloudAccountId?: string | null;
  serviceType?: { providerDefaults?: Record<string, string> | null } | null;
}

/** Access to accounts at providers. Everything from here is a secret. */
export interface ProviderCredentialsApi {
  /** `null` for the account of the operator. Throws when the account of the customer no longer exists. */
  accountOf(
    subject: Pick<ProviderAccountSubject, 'customerCloudAccountId'>,
  ): Promise<CustomerProviderAccountRecord | null>;
  /** Credentials as the provider functions take them. Those of a customer never mix with those of the operator. */
  providerDefaultsFor(subject: ProviderAccountSubject): Promise<Record<string, string>>;
  /** Throws when the account of the customer belongs to another provider. */
  credentialsFor(subject: ProviderAccountSubject, providerId: string): Promise<ProvisioningCredentials>;
}

/** The registrars of this installation, see the contribution `domainRegistrar`. */
export interface RegistrarsApi {
  find(providerId: string): DomainRegistrarApi | null;
  listIds(): string[];
  /** The id when the registrar is not there (anymore). */
  getDisplayName(providerId: string): string;
}

/** A fact about a service that an add-on delivers itself. */
export interface ServiceLifecycleReport {
  moduleKey: string;
  subscriptionId: string;
  subscriptionItemId: string;
  /**
   * `ready`: delivered. `failed`: the provider refused it. `retrying`: a failed delivery was started again. `renewed`:
   * paid at the provider for another period. `ended_elsewhere`: it cannot be delivered anymore.
   */
  type: 'ready' | 'failed' | 'retrying' | 'renewed' | 'ended_elsewhere';
  /** Identifies the fact within the service. Reported again it changes nothing. */
  key: string;
  payload?: {
    /** `ready`: how the service is called at the provider. */
    reference?: string;
    /** `failed`: a reason that customers may see. */
    message?: string;
    /** `renewed`: cost of a regular period at the provider in EUR, without margins. Missing: unchanged. */
    regularPrice?: number;
  };
}

/** Turns facts about services into the state and the prices of their subscriptions. */
export interface ServiceLifecycleApi {
  report(report: ServiceLifecycleReport): Promise<void>;
  /** Repeats what could not be done at once. */
  processDue(): Promise<void>;
}

/** The company that the current tenant is. */
export interface IssuerApi {
  /** `null` while no name is set. */
  findIssuerName(): string | null;
  /** Two-letter code in upper case, `DE` while none is set. */
  getCountry(): string;
}
