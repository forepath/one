import { Injectable } from '@nestjs/common';
import type { MigrationInterface } from 'typeorm';

import type { AddonCustomerTask, AddonCustomerTasksContext } from '../customer-tasks/customer-tasks.types';
import type { DeclaredMeterDefinition } from '../dto/declared-meter.dto';
import type { MeterCollectContext, MeterCollectSample } from '../dto/meter-collect.types';
import type { ServicePlanEntity } from '../entities/service-plan.entity';
import type { AlertDatasetProvider, DeclaredAlertRule } from '../metrics/alert-rules.types';
import type { MetricChart, MetricQuery } from '../metrics/service-metrics.types';
import type { QuickSearchSource } from '../quick-search/quick-search.source';
import type { DeclaredChildAddon } from '../utils/addon-children.utils';
import type { AddonConfigFieldDefinition } from '../utils/addon-config.utils';
import type { AddonNavigationEntryDefinition } from '../utils/addon-navigation.utils';
import type { BillingNotificationSink } from '../utils/billing-notification-sink.types';
import type { ContributorJobDefinition } from '../utils/contributor-job.types';
import type { ProviderSettingDefinition } from '../utils/provider-settings.types';
import type { ServiceTabDefinition } from '../utils/service-detail-tabs.utils';
import { registerAddonModuleKinds, type ServiceKind } from '../utils/service-kind.utils';

export interface AddonLifecycleContext {
  subscriptionId: string;
  subscriptionItemId?: string;
  addonId: string;
  addonKey: string;
  provider: string;
  providerReference?: string;
  configSnapshot?: Record<string, unknown>;
  hostname?: string;
  /**
   * Teardown only: `deactivation` when the add-on is removed from a running service (mid-life), `subscription-teardown`
   * when the whole subscription ends (its server is deleted right after, so remote cleanup is pointless).
   */
  teardownReason?: 'deactivation' | 'subscription-teardown';
  /**
   * Module sink bound to this module and service: `notify({ code: '<moduleKey>.<code>', severity, params })` publishes
   * `addon.notice` to the service owner (and staff). Optional: absent in tests and older hosts.
   */
  notify?: BillingNotificationSink;
}

/** Context of a metrics request for one active module add-on of a service. */
export interface AddonMetricsContext extends AddonLifecycleContext {
  subscriptionItemId: string;
}

/** Outcome of a module runtime guard; a refusal carries a stable `code` and a customer-safe `message`. */
export type AddonGuardResult = { allowed: true } | { allowed: false; code: string; message: string };

/** Where a runtime guard is evaluated. */
export type AddonGuardPhase = 'order' | 'config-change' | 'execution';

/** Context of a module runtime guard (activation or removal of one module add-on). */
export interface AddonGuardContext {
  /** Absent at order time (the subscription does not exist yet). */
  subscriptionId?: string;
  subscriptionItemId?: string;
  /** Catalog add-on id of the module add-on being activated or removed. */
  addonId: string;
  moduleKey: string;
  /** Acting customer (order / config change); absent for worker re-checks. */
  userId?: string;
  /**
   * Module keys active on the service once the change is applied (activation: including the add-on being added;
   * removal: without the add-ons being removed). Pending rows count as active.
   */
  activeModuleKeys: string[];
  phase: AddonGuardPhase;
}

/** Readiness of a module on one service (see `BillingAddonModule.readiness`). */
export type AddonReadiness = 'ready' | 'pending' | 'failed';

/** Module another module needs on the same service (by module key). */
export interface AddonRequiredModule {
  moduleKey: string;
}

/** @deprecated Prefer ServiceTabDefinition — kept as an alias for addon module typing. */
export type AddonServiceTabDefinition = ServiceTabDefinition;

/** One order of a service whose provider has no server hooks. */
export interface AddonOrderContext {
  /** Absent in public price previews. */
  userId?: string;
  plan: ServicePlanEntity;
  provider: string;
  /** Credentials of the provider: the chosen customer account (strict) or the service type's. */
  providerDefaults: Record<string, string>;
  customerCloudAccountId: string | null;
  config: Record<string, unknown>;
}

/** Cost of one billing period at the provider in EUR, without margins. The core turns it into prices. */
export interface AddonInfrastructurePrice {
  regular: number;
  /** First period; null: unknown, the plan's own first price applies. */
  first: number | null;
}

/** Something customers can order under a plan, with its cost at the provider per way to order it. */
export interface AddonCatalogOffer {
  name: string;
  prices: Readonly<Record<string, AddonInfrastructurePrice>>;
}

/**
 * Part of a module that prepares orders of its service kind: checks what the customer chose, knows what it costs at the
 * provider and reserves it. Prices, invoices and the state of the subscription stay with the core.
 */
export interface AddonOrdering {
  /** Provider for a configuration when the customer did not choose one; null: the plan's first. */
  chooseProvider(plan: ServicePlanEntity, providers: string[], config: Record<string, unknown>): Promise<string | null>;
  /** Cost of a configuration for previews; null while nothing was chosen or without a price. */
  price(ctx: AddonOrderContext): Promise<AddonInfrastructurePrice | null>;
  /** Everything a plan offers at the given providers, for public price lists. Costs only: the core sets the prices. */
  listOffers?(plan: ServicePlanEntity, providers: string[]): Promise<AddonCatalogOffer[]>;
  /** Refuses orders that cannot be fulfilled (4xx) and returns the configuration to store. */
  prepare(ctx: AddonOrderContext): Promise<{ config: Record<string, unknown>; price: AddonInfrastructurePrice | null }>;
  /**
   * Keys of `config` that are secrets for one use (transfer codes): never stored with the service and never part of an
   * offer.
   */
  readonly secretConfigKeys: readonly string[];
  /**
   * Called once the subscription exists, before anything is charged. A refusal takes the order back. Returns the name
   * the service is shown with.
   */
  reserve(ctx: {
    userId: string;
    subscriptionId: string;
    itemId: string;
    provider: string;
    customerCloudAccountId: string | null;
    config: Record<string, unknown>;
  }): Promise<{ displayName: string }>;
  /** The next period was paid at the provider already: a cancellation takes effect one period later. */
  isNextPeriodCommitted?(subscriptionId: string): Promise<boolean>;
}

export interface BillingAddonModule {
  readonly key: string;
  readonly displayName: string;
  /** Services the module can be used on; default: servers only. */
  readonly serviceKinds?: readonly ServiceKind[];
  /** Set by the module that delivers a service kind other than servers. */
  readonly ordering?: AddonOrdering;
  /**
   * Declared config fields (like provider envDefaultFields / script env vars).
   * Persisted onto the catalog addon `configSchema` at create/update; admins set defaults only.
   */
  readonly configFields?: AddonConfigFieldDefinition[];
  /**
   * Required usage meters declared by the module implementation.
   * Sideloaded onto the catalog addon as non-removable attachments.
   */
  readonly meters?: DeclaredMeterDefinition[];
  /**
   * Additional service-detail tabs registered when a subscription has this module addon active.
   */
  readonly serviceTabs?: AddonServiceTabDefinition[];
  /**
   * Sidebar entries of the module (customer area after "Projects", admin area in "Extensions"). Resolved per user by
   * `GET /contributor/navigation`; the console renders an entry only when its contributor registers a page for the id.
   */
  readonly navigationEntries?: readonly AddonNavigationEntryDefinition[];
  /**
   * Child addons (by catalog addon key) selected together with this module addon. Shown locked in the admin UI;
   * admins may add further children on the catalog addon.
   */
  readonly childAddons?: DeclaredChildAddon[];
  /**
   * Modules this module needs on the same service (hard dependency). The required module's catalog add-on (the
   * integrated one first) is selected together with this add-on at order and config-change time (implicitly allowed
   * like a mandatory child), provisioned before it and torn down after it. Removing this add-on never removes the
   * required module; removing the required module is refused (`CONFIG_CHANGE_ADDON_REQUIRED`) while this add-on stays.
   */
  readonly requiredModules?: readonly AddonRequiredModule[];
  /**
   * Modules this module integrates with when they are active on the same service (soft dependency): never selected,
   * required or ordered automatically. Shown as hints in the admin catalog; the module checks at runtime whether they
   * are active and offers the related features only then (e.g. the Application Store publishes hostnames through the
   * DNS Manager when it is there).
   */
  readonly optionalModules?: readonly AddonRequiredModule[];
  /**
   * Optional runtime guards, evaluated at order, config change and again by the worker right before provisioning /
   * teardown (not on subscription teardown). A refusal (or a guard failing or exceeding its time budget) rejects the
   * change with `ADDON_GUARD_REFUSED` and the module's message. Keep them cheap: cached state only.
   */
  readonly guards?: {
    canActivate?(ctx: AddonGuardContext): Promise<AddonGuardResult>;
    canDeactivate?(ctx: AddonGuardContext): Promise<AddonGuardResult>;
  };
  /**
   * Optional readiness of the module on one service (e.g. tooling installed). Dependents wait for `ready` through
   * `AddonRuntimeGuardService.whenReady` instead of blocking provisioning. Omitted = always ready.
   */
  readiness?(ctx: AddonLifecycleContext): Promise<AddonReadiness>;
  /**
   * Periodic worker jobs for this module. Code modules only (not declarative script jsonb).
   */
  readonly jobs?: ContributorJobDefinition[];
  /**
   * Extra SQL migrations applied after host TypeORM migrations.
   * Plugin entity classes are not injected into TypeORM `forRoot`.
   */
  readonly migrations?: Array<new () => MigrationInterface>;
  provision(ctx: AddonLifecycleContext): Promise<void>;
  teardown(ctx: AddonLifecycleContext): Promise<void>;
  /**
   * Optional pull hook for meters with collectionIntervalMs.
   * Invoked by the meter-collect job when due; omit to keep meters push-only.
   */
  collectMeters?(ctx: MeterCollectContext): Promise<MeterCollectSample[]>;
  /**
   * Optional standard metric charts for a service with this add-on active (shown in the service's Monitoring section,
   * rendered by the console; no frontend code needed). Output is validated; failures show as "not available".
   */
  getMetrics?(ctx: AddonMetricsContext, query: MetricQuery): Promise<MetricChart[]>;
  /**
   * Predefined alert rules for services with this add-on active. Evaluated only while the Alerts add-on is active on
   * the same service; customers can switch them off but not change them.
   */
  readonly alertRules?: readonly DeclaredAlertRule[];
  /** Optional datasets for alert rules besides the charts of `getMetrics` (e.g. one per container). */
  readonly alertDatasets?: AlertDatasetProvider;
  /**
   * Console settings of the module (Administration → Settings → Add-ons → <name>, one tab per module named after
   * `displayName`), with the same rules as provider settings. Read them per call inside the tenant context.
   */
  readonly settings?: readonly ProviderSettingDefinition[];
  /**
   * Integrated (first-party) add-on: Decabill keeps one catalog add-on for this module in every tenant. It is created
   * on startup when missing (an existing catalog add-on of the module is adopted), stays active and cannot be deleted;
   * its identity (key, implementation type, module key) is locked, everything else stays configurable by admins.
   * Being in the catalog does not offer it anywhere: admins still attach it to plans.
   */
  readonly integratedCatalogAddon?: IntegratedCatalogAddonDefinition;
  /**
   * Called after a service plan's defaults were prepared for saving (create / update), for modules that react to plan
   * changes. Must not change the defaults.
   */
  onPlanSaved?(ctx: AddonPlanContext): Promise<void>;
  /**
   * Small JSON summary of the module for one service, embedded in the item detail (`addonSummaries[moduleKey]`)
   * while the add-on is active. Keep it cheap: cached values only, no remote calls.
   */
  getServiceSummary?(ctx: AddonMetricsContext): Promise<Record<string, unknown> | null>;
  /**
   * Things the customer should do about this module, shown as tasks on their dashboard until the cause is gone (e.g.
   * firing alerts). Types start with `<key>.`; the console words them (`customerTaskPresenters` of its contributor).
   * Each task names the read scope of its data, so access tokens without that scope do not get it.
   * Report the given services only, from stored state: at most two seconds, no remote calls.
   */
  getCustomerTasks?(ctx: AddonCustomerTasksContext): Promise<AddonCustomerTask[]>;
  /**
   * Kinds of records the console's quick search finds, one source per area. Types start with `<key>.`; the console
   * names and links them (`quickSearchKinds` of its contributor). Every source names the navigation entry (`page`) it
   * belongs to and is only asked while the caller has that page. Its query must carry the conditions of the list route
   * (tenant, owner, visibility), its scopes must be the ones of that route.
   */
  readonly quickSearch?: readonly QuickSearchSource[];
}

/** Seed of an integrated module's catalog add-on (only used when the tenant has none yet). */
export interface IntegratedCatalogAddonDefinition {
  /** Catalog key (unique per tenant), usually the module key. */
  key: string;
  name: string;
  description?: string;
  /** Compatible OS images of the created catalog add-on (admins may change them later). Omitted = every image. */
  compatibleOsImages?: readonly string[];
}

/** Plan being saved (`providerConfigDefaults` after addon list reconciliation). */
export interface AddonPlanContext {
  providerConfigDefaults: Record<string, unknown>;
}

/**
 * Registry of dynamically loaded addon modules (DYNAMIC_ADDON_MODULES) and builtins.
 */
@Injectable()
export class AddonModuleRegistryService {
  private readonly modules = new Map<string, BillingAddonModule>();

  register(module: BillingAddonModule): void {
    registerAddonModuleKinds(module.key, module.serviceKinds);
    this.modules.set(module.key, module);
  }

  get(key: string): BillingAddonModule | undefined {
    return this.modules.get(key);
  }

  has(key: string): boolean {
    return this.modules.has(key);
  }

  list(): BillingAddonModule[] {
    return Array.from(this.modules.values());
  }
}
