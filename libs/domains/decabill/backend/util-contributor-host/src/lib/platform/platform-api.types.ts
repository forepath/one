import type { AddonLifecycleContext, AddonReadiness, BillingAddonModule } from '../addons/addon-module.types';
import type { MetricChart } from '../metrics/service-metrics.types';
import type {
  BillingModuleNotice,
  BillingModuleNoticeResolution,
  BillingNotificationSink,
} from '../notices/billing-notification-sink.types';
import type { PortClaim } from '../servers/port-claims.types';

import type {
  AddonRecord,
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
  /** Services of a customer that have a server and the add-on, with subscription and plan. */
  findLiveProvisionedWithActiveModule(userId: string, moduleKey: string, limit?: number): Promise<ServiceRecord[]>;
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

/** The company that the current tenant is. */
export interface IssuerApi {
  /** `null` while no name is set. */
  findIssuerName(): string | null;
}
